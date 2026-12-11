"""Anuncios oficiales del BOE sobre herencias sin herederos conocidos y bienes sin dueño conocido.

Flujo: se recorren los sumarios diarios (hoy y, poco a poco, hacia atrás), se seleccionan por el
título los anuncios de interés, se lee su texto y se guardan los campos publicados (ver
app/models/notices.py). Después se localiza cada inmueble:
  1. por la referencia catastral publicada en el anuncio (dato oficial);
  2. si no hay referencia, por la dirección publicada (CartoCiudad -> portal -> referencia):
     es un indicio que una persona debe verificar.
Nunca se busca a personas vivas ni se cruzan apellidos: el anuncio ya dice qué bienes son.
"""
from __future__ import annotations

import logging
import re
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext, SourceError, SourceUnreachable
from app.connectors.boe import BOE, classify_title, extract, is_urban, iter_items, norm, phase_of
from app.connectors.cartociudad import CartoCiudad
from app.connectors.catastro_ovc import CatastroOVC
from app.core.territory_codes import PROVINCES
from app.models import Municipality, Parcel
from app.models.notices import NoticeScanDay, OfficialNotice

log = logging.getLogger(__name__)

# Nombres de provincia normalizados (con sus variantes bilingües) -> código INE.
_PROV_NAMES: dict[str, str] = {}
for _code, (_name, _ccaa) in PROVINCES.items():
    for part in re.split(r"[/,]", _name):
        part = norm(part).strip()
        if len(part) > 3:  # se descartan artículos sueltos («A» Coruña, «La» Rioja…)
            _PROV_NAMES[part] = _code
_PROV_NAMES.update({"la coruna": "15", "coruna": "15", "a coruna": "15", "baleares": "07", "illes balears": "07", "alava": "01", "orense": "32", "gerona": "17", "lerida": "25", "vizcaya": "48", "guipuzcoa": "20"})

STREET_RE = re.compile(
    r"((?:calle|c/|c\.|avda\.?|avenida|plaza|pza\.?|r[uú]a|travesía|travesia|camino|paseo|ronda|carretera|ctra\.?|glorieta|callej[oó]n|barrio|urbanizaci[oó]n|lugar)\s+[^,;()]+?)"
    r"(?:,?\s*(?:n\.?\s?º|nº|n\.|número|numero|num\.?)?\s*(\d{1,4}))",
    re.I,
)
TOWN_RE = re.compile(r"(?:t[ée]rmino municipal de|municipio de|t\.\s?m\.\s?de|sita?s? en|situada en|localidad de)\s+([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñü' -]{2,40}?)(?=\s*[,(.;]|\s+con\s|\s+y\s|$)")
PAREN_TOWN_RE = re.compile(r"(?:\.\s*|,\s*)([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñü' -]{2,40}?)\s*\(([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñü/ -]{2,30})\)")


def province_from(text: str) -> str | None:
    """Provincia del órgano que publica (p. ej. «Delegación de Economía y Hacienda de Huelva»)."""
    n = norm(text)
    cands = []
    for pat in (r"economia y hacienda\s+(?:de|en)\s+([a-z ]+?)(?:,|\.|\s+(?:del|de la|sobre|por|relativo|en relacion)\b|$)",
                r"delegacion especial[a-z ]*?\s+(?:de|en)\s+([a-z ]+?)(?:,|\.|\s+(?:del|sobre|por)\b|$)"):
        m = re.search(pat, n)
        if m:
            cands.append(m.group(1).strip())
    cands += [k for k in _PROV_NAMES if re.search(rf"\b{re.escape(k)}\b", n)]
    for c in cands:
        if c in _PROV_NAMES:
            return _PROV_NAMES[c]
    return None


def _guess_town(desc: str) -> str | None:
    m = re.search(r"\(([^()]{3,40})\)\s*\.?\s*$", desc)  # «… Letra B (Salamanca).»
    if m:
        return m.group(1).strip()
    parts = [x.strip() for x in re.split(r"\.\s+", desc) if x.strip()]
    if len(parts) >= 2 and STREET_RE.search(parts[0]) and re.match(r"^[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñü' -]{2,40}$", parts[1]):
        return parts[1]  # «Plaza de las Flores nº 16. Isla Cristina. Huelva»
    m = TOWN_RE.search(desc)
    if m:
        return m.group(1).strip()
    m = PAREN_TOWN_RE.search(desc)
    if m:
        return m.group(1).strip()
    return None


def address_query(desc: str, fallback_town: str | None) -> tuple[str, str | None] | None:
    m = STREET_RE.search(desc)
    if not m:
        return None
    street = re.sub(r"\s+", " ", m.group(1)).strip(" ,.")
    town = _guess_town(desc) or fallback_town
    q = f"{street} {m.group(2)}" + (f", {town}" if town else "")
    return q, town, m.group(2)


def _same_town(a: str | None, b: str | None) -> bool:
    if not a or not b:
        return False
    a, b = norm(a), norm(b)
    return a == b or a in b or b in a


def _active_provinces(db: Session) -> set[str]:
    return set(db.scalars(select(Municipality.province_code).where(Municipality.research_active.is_(True))).all())


def locate(db: Session, n: OfficialNotice, ctx: QueryContext | None = None, geocode: bool = True) -> list[dict]:
    """Localiza los inmuebles del anuncio. Devuelve la lista de coincidencias (también se guarda)."""
    d = n.data or {}
    matches: list[dict] = []
    seen: set[str] = set()
    ovc = CatastroOVC(ctx)
    cc = CartoCiudad(ctx) if geocode else None
    prov_name = PROVINCES.get(n.province or "", (None,))[0]
    try:
        # 1) Referencias catastrales publicadas (solo urbanas: las rústicas no son viviendas)
        for rc in d.get("referencias_catastrales") or []:
            rc14 = rc[:14]
            if rc14 in seen:
                continue
            seen.add(rc14)
            desc = next((b for b in d.get("bienes") or [] if rc in b), None)
            rustic = bool(re.match(r"^\d{5}[A-Z]\d{3}", rc14))  # formato de rústica: provincia+municipio+sector+polígono
            mt = {"texto": desc, "rc": rc14, "rc_publicada": rc, "metodo": "referencia_publicada", "rustica": rustic, "verificar": False}
            p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc14))
            if p is not None:
                mt.update(_parcel_info(db, p))
            elif not rustic:
                try:
                    c = ovc.coords_of(rc14)
                    if c:
                        mt.update({"lon": c.get("lon"), "lat": c.get("lat"), "address": c.get("address")})
                except SourceError as e:
                    mt["aviso"] = f"Catastro sin respuesta ({e.code})"
            matches.append(mt)

        # 2) Direcciones publicadas (bienes urbanos sin referencia y último domicilio del causante)
        if cc is not None:
            items = [(b, "direccion_publicada") for b in d.get("bienes") or [] if is_urban(b) and not any(r in b for r in d.get("referencias_catastrales") or [])]
            if d.get("ultimo_domicilio"):
                items.append((d["ultimo_domicilio"], "ultimo_domicilio"))
            fallback = _guess_town(d.get("fallecimiento") or "") or prov_name
            queries: list[tuple[str, str, str, str | None, str]] = []
            for desc, method in items[:15]:
                aq = address_query(desc, fallback)
                if not aq:
                    continue
                q, town, number = aq
                queries.append((desc, method, q, town, number))
                # «Calle Angosta, nº 34, nº36, nº38 y nº40»: un portal por número publicado
                sm = STREET_RE.search(desc)
                extra = re.findall(r"(?:n\.?\s?º|nº|números?)\s*(\d{1,4})", desc[sm.end():sm.end() + 80]) if sm else []
                for num in extra:
                    if num != number:
                        queries.append((desc, method, q.replace(f" {number}", f" {num}", 1), town, num))
            for desc, method, q, town, number in queries[:30]:
                try:
                    cands = cc.candidates(q, limit=5)
                except SourceError as e:
                    matches.append({"texto": desc, "metodo": method, "verificar": True, "aviso": f"Geocodificador sin respuesta ({e.code})"})
                    continue
                same_place = [c for c in cands if c.get("type") == "portal" and c.get("cadastral_ref") and (_same_town(c.get("municipality"), town) or (town is None and _same_town(c.get("province"), prov_name)))]
                # El número de portal debe coincidir: el portal vecino es otra finca.
                best = next((c for c in same_place if str(c.get("portal") or "").strip().lstrip("0") == number.lstrip("0")), None)
                if not best:
                    near = same_place[0].get("label") if same_place else None
                    matches.append({"texto": desc, "metodo": method, "consulta": q, "verificar": True,
                                    "aviso": "Dirección no localizada con certeza" + (f" (el portal más próximo es {near}; no se asume que sea el mismo)" if near else "")})
                    continue
                rc14 = best["cadastral_ref"][:14]
                if rc14 in seen:
                    continue
                seen.add(rc14)
                mt = {"texto": desc, "consulta": q, "rc": rc14, "metodo": method, "verificar": True, "address": best.get("label"), "lon": best.get("lng"), "lat": best.get("lat"), "municipality": best.get("municipality")}
                p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc14))
                if p is not None:
                    mt.update(_parcel_info(db, p))
                matches.append(mt)
    finally:
        ovc.close()
        if cc is not None:
            cc.close()
    n.matches = matches
    act = _active_provinces(db)
    n.in_active_zone = bool((n.province and n.province in act) or any(m.get("active_zone") for m in matches))
    return matches


def _parcel_info(db: Session, p: Parcel) -> dict:
    from geoalchemy2.shape import to_shape

    out = {"parcel_id": str(p.id), "address": p.address, "is_residential": p.is_residential, "score": p.abandonment_score}
    if p.centroid is not None:
        c = to_shape(p.centroid)
        out.update({"lon": c.x, "lat": c.y})
    if p.municipality_id:
        m = db.get(Municipality, p.municipality_id)
        out["active_zone"] = bool(m and m.research_active)
        out["municipality"] = m.name if m else None
    return out


def ingest(db: Session, boe: BOE, item: dict, kind: str, pub: date, ctx: QueryContext | None, geocode: bool = True) -> OfficialNotice | None:
    if db.scalar(select(OfficialNotice.id).where(OfficialNotice.external_id == item["id"])):
        return None
    lines = boe.document(item["id"])
    data = extract(kind, lines, item.get("title") or "")
    n = OfficialNotice(
        source="boe",
        external_id=item["id"],
        pub_date=pub,
        kind=kind,
        phase=phase_of(item["title"]),
        title=item["title"][:2000],
        organism=item.get("department"),
        province=(province_from(item["title"]) or province_from(data.get("ultimo_domicilio") or "")
                  or province_from(data.get("fallecimiento") or "") or province_from(" ".join(lines[-3:]))),
        url_html=item["url_html"],
        url_pdf=item.get("url_pdf"),
        data=data,
        matches=[],
    )
    db.add(n)
    db.flush()
    try:
        locate(db, n, ctx, geocode=geocode)
    except SourceError as e:  # la localización se puede repetir después
        n.matches = [{"aviso": f"Localización pendiente: {e.code}"}]
    return n


def reprocess(db: Session, ctx: QueryContext | None = None, ids: list | None = None) -> dict:
    """Vuelve a leer los anuncios guardados (p. ej. tras mejorar el lector) y a localizar sus bienes.
    Respeta la revisión humana: no cambia el estado ni el expediente enlazado."""
    q = select(OfficialNotice)
    if ids:
        q = q.where(OfficialNotice.id.in_(ids))
    out = {"releidos": 0, "errores": 0, "detenido": None}
    boe = BOE(ctx)
    try:
        for n in db.scalars(q.order_by(OfficialNotice.pub_date.desc())).all():
            try:
                lines = boe.document(n.external_id)
            except SourceUnreachable as e:
                out["detenido"] = str(e)[:300]
                break
            except SourceError:
                out["errores"] += 1
                continue
            n.data = extract(n.kind, lines, n.title)
            n.phase = phase_of(n.title)
            n.province = (province_from(n.title) or province_from(n.data.get("ultimo_domicilio") or "")
                          or province_from(n.data.get("fallecimiento") or "") or province_from(" ".join(lines[-3:])))
            try:
                locate(db, n, ctx)
            except SourceError:
                pass
            db.commit()
            out["releidos"] += 1
    finally:
        boe.close()
    return out


def scan(db: Session, ctx: QueryContext | None = None, days_back: int = 1095, max_days: int = 120, today: date | None = None, geocode: bool = True) -> dict:
    """Revisa los últimos 3 días siempre y, además, los días más antiguos aún no revisados
    (hasta `days_back` días atrás), como mucho `max_days` sumarios por ejecución."""
    today = today or datetime.now(timezone.utc).date()
    done = set(db.scalars(select(NoticeScanDay.day).where(NoticeScanDay.source == "boe")).all())
    recent = [today - timedelta(days=i) for i in range(0, 3)]
    older = [today - timedelta(days=i) for i in range(3, days_back + 1) if (today - timedelta(days=i)) not in done]
    days = [d for d in recent] + older[: max(0, max_days - len(recent))]
    out = {"dias_revisados": 0, "sin_boe": 0, "anuncios_nuevos": 0, "por_tipo": {}, "detenido": None, "pendientes": max(0, len(older) - (max_days - len(recent)))}
    boe = BOE(ctx)
    try:
        for d in days:
            try:
                s = boe.sumario(d)
            except SourceUnreachable as e:
                out["detenido"] = str(e)[:300]
                break
            found = 0
            if s is not None:
                for item in iter_items(s):
                    kind = classify_title(item["title"])
                    if not kind:
                        continue
                    try:
                        n = ingest(db, boe, item, kind, d, ctx, geocode=geocode)
                    except SourceUnreachable as e:
                        out["detenido"] = str(e)[:300]
                        break
                    except SourceError as e:
                        log.warning("BOE %s: %s", item["id"], e)
                        continue
                    if n is not None:
                        found += 1
                        out["anuncios_nuevos"] += 1
                        out["por_tipo"][kind] = out["por_tipo"].get(kind, 0) + 1
                if out["detenido"]:
                    db.rollback()
                    break
            else:
                out["sin_boe"] += 1
            row = db.get(NoticeScanDay, ("boe", d)) or NoticeScanDay(source="boe", day=d)
            row.scanned_at, row.published, row.found = datetime.now(timezone.utc), s is not None, found
            db.merge(row)
            db.commit()
            out["dias_revisados"] += 1
    finally:
        boe.close()
    covered = db.scalars(select(NoticeScanDay.day).where(NoticeScanDay.source == "boe").order_by(NoticeScanDay.day.asc()).limit(1)).first()
    out["revisado_desde"] = covered.isoformat() if covered else None
    return out
