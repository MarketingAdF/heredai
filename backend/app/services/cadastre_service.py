"""Servicio catastral: obtención, almacenamiento y consulta de parcelas, edificios e inmuebles.

Estrategia de consulta de una parcela (en cascada, sin inventar nunca datos):
  1. Base de datos local (si ya se importó o consultó).
  2. Catastro OVC (Consulta_RCCOOR / DNPRC) + INSPIRE WFS (geometría y edificios).
  3. Si el Catastro no es accesible desde el servidor: CartoCiudad (IGN) da el portal más
     cercano con su RC; la respuesta indica `catastro_unreachable=True` para que el
     navegador del usuario consulte el Catastro directamente (CORS abierto) y reenvíe la
     respuesta original a /api/catastro/relay, donde se procesa con el mismo parser.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from geoalchemy2.elements import WKTElement
from geoalchemy2.shape import to_shape
from shapely.geometry import MultiPolygon, mapping
from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext, SourceError, SourceNoData, SourceUnreachable, log_source_query
from app.connectors.cartociudad import CartoCiudad
from app.connectors.catastro_inspire import CatastroInspire, utm_epsg_for
from app.connectors.catastro_ovc import CatastroOVC, normalize_rc, parse_dnprc, parse_rccoor
from app.models import Building, Municipality, Parcel, Property
from app.services import scoring

log = logging.getLogger(__name__)
RESIDENTIAL_USES = ("1_residential", "residential")


def _now():
    return datetime.now(timezone.utc)


def _wkt(g) -> WKTElement | None:
    if g is None:
        return None
    if not isinstance(g, MultiPolygon):
        g = MultiPolygon([g]) if g.geom_type == "Polygon" else g
    return WKTElement(g.wkt, srid=4326)


def municipality_for_point(db: Session, lon: float, lat: float) -> Municipality | None:
    return db.scalar(
        select(Municipality).where(func.ST_Intersects(Municipality.geom, func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326))).limit(1)
    )


def upsert_parcels(db: Session, items: list[dict], source: str, cell_id: uuid.UUID | None = None, municipality_id: uuid.UUID | None = None) -> int:
    n = 0
    now = _now()
    for chunk_start in range(0, len(items), 500):
        rows = []
        for it in items[chunk_start : chunk_start + 500]:
            g = it.get("geometry")
            c = g.representative_point() if g is not None else None
            rows.append(
                {
                    "id": uuid.uuid4(),
                    "cadastral_ref": it["cadastral_ref"],
                    "inspire_local_id": it.get("inspire_local_id"),
                    "label": it.get("label"),
                    "area_m2": it.get("area_m2"),
                    "geom": _wkt(g),
                    "centroid": WKTElement(c.wkt, srid=4326) if c is not None else None,
                    "source": source,
                    "fetched_at": now,
                    "raw": it.get("raw") or {},
                    "cell_id": cell_id,
                    "municipality_id": municipality_id,
                    "process_status": "pending",
                    "abandonment_factors": [],
                    "created_at": now,
                    "updated_at": now,
                }
            )
        stmt = pg_insert(Parcel).values(rows)
        stmt = stmt.on_conflict_do_update(
            index_elements=["cadastral_ref"],
            set_={
                "inspire_local_id": stmt.excluded.inspire_local_id,
                "label": stmt.excluded.label,
                "area_m2": stmt.excluded.area_m2,
                "geom": func.coalesce(stmt.excluded.geom, Parcel.geom),
                "centroid": func.coalesce(stmt.excluded.centroid, Parcel.centroid),
                "fetched_at": stmt.excluded.fetched_at,
                "cell_id": func.coalesce(Parcel.cell_id, stmt.excluded.cell_id),
                "municipality_id": func.coalesce(Parcel.municipality_id, stmt.excluded.municipality_id),
                "updated_at": now,
            },
        )
        db.execute(stmt)
        n += len(rows)
    return n


def upsert_buildings(db: Session, items: list[dict], source: str) -> int:
    now = _now()
    n = 0
    for chunk_start in range(0, len(items), 500):
        rows = []
        for it in items[chunk_start : chunk_start + 500]:
            rows.append(
                {
                    "id": uuid.uuid4(),
                    "inspire_id": it["inspire_id"],
                    "cadastral_ref": it.get("cadastral_ref"),
                    "condition_of_construction": it.get("condition_of_construction"),
                    "year_built": it.get("year_built"),
                    "current_use": it.get("current_use"),
                    "n_dwellings": it.get("n_dwellings"),
                    "n_building_units": it.get("n_building_units"),
                    "floors_above_ground": it.get("floors_above_ground"),
                    "official_area_m2": it.get("official_area_m2"),
                    "geom": _wkt(it.get("geometry")),
                    "source": source,
                    "fetched_at": now,
                    "raw": {},
                    "created_at": now,
                    "updated_at": now,
                }
            )
        stmt = pg_insert(Building).values(rows)
        cols = ["condition_of_construction", "year_built", "current_use", "n_dwellings", "n_building_units", "floors_above_ground", "official_area_m2", "geom", "fetched_at", "cadastral_ref"]
        stmt = stmt.on_conflict_do_update(index_elements=["inspire_id"], set_={c: getattr(stmt.excluded, c) for c in cols} | {"updated_at": now})
        db.execute(stmt)
        n += len(rows)
    # Vincular edificios con su parcela por RC
    db.execute(
        text("UPDATE buildings b SET parcel_id = p.id FROM parcels p WHERE b.parcel_id IS NULL AND b.cadastral_ref = p.cadastral_ref")
    )
    return n


def aggregate_parcel(db: Session, p: Parcel) -> None:
    bs = db.scalars(select(Building).where(Building.cadastral_ref == p.cadastral_ref)).all()
    if not bs:
        return
    order = {"ruin": 3, "declined": 2, "demolished": 1, "functional": 0}
    p.n_buildings = len(bs)
    p.n_dwellings = sum(b.n_dwellings or 0 for b in bs) or None
    years = [b.year_built for b in bs if b.year_built]
    p.year_built = min(years) if years else p.year_built
    floors = [b.floors_above_ground for b in bs if b.floors_above_ground]
    p.floors_max = max(floors) if floors else None
    areas = [b.official_area_m2 for b in bs if b.official_area_m2]
    p.built_area_m2 = sum(areas) if areas else p.built_area_m2
    conds = [b.condition_of_construction for b in bs if b.condition_of_construction]
    p.worst_condition = max(conds, key=lambda c: order.get(c, 0)) if conds else None
    uses = {b.current_use for b in bs if b.current_use}
    p.is_residential = any(u.startswith(RESIDENTIAL_USES) for u in uses) or bool(p.n_dwellings)
    if uses and not p.land_use:
        p.land_use = ", ".join(sorted(uses))


def score_parcel(db: Session, p: Parcel) -> scoring.AbandonmentResult:
    from app.models import Evidence

    evs = db.scalars(select(Evidence).where(Evidence.parcel_id == p.id)).all()
    images = [{"score": e.data.get("score", 0), "confidence": e.confidence or 0.5} for e in evs if e.kind == "ia_analisis" and "score" in (e.data or {})]
    visits = [{"score": e.data.get("score", 0)} for e in evs if e.kind == "visita" and "score" in (e.data or {})]
    has_bu = bool(p.n_buildings) or db.scalar(select(func.count()).select_from(Building).where(Building.cadastral_ref == p.cadastral_ref)) > 0
    r = scoring.abandonment_index(worst_condition=p.worst_condition, year_built=p.year_built, has_building_data=has_bu, image_analyses=images, visits=visits)
    p.abandonment_score = r.score
    p.abandonment_level = r.level
    p.abandonment_confidence = r.confidence
    p.abandonment_factors = [f.as_dict() for f in r.factors]
    return r


def store_properties(db: Session, props: list[dict], source: str, raw: dict | None = None) -> list[Property]:
    out = []
    for d in props:
        rc20 = d.get("cadastral_ref20")
        if not rc20 or len(rc20) != 20:
            continue
        pr = db.scalar(select(Property).where(Property.cadastral_ref20 == rc20))
        if pr is None:
            pr = Property(cadastral_ref20=rc20, cadastral_ref14=rc20[:14], source=source)
            db.add(pr)
            db.flush()  # la sesión no hace autoflush: evita duplicar el mismo inmueble en la misma tanda
        for k in ("property_class", "address", "stair", "floor", "door", "postal_code", "use", "built_area_m2", "participation_pct", "year_built"):
            v = d.get(k)
            if v not in (None, ""):
                setattr(pr, k, v)
        if d.get("constructions"):
            pr.constructions = d["constructions"]
        pr.fetched_at = _now()
        pr.raw = raw or pr.raw or {}
        parcel = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc20[:14]))
        if parcel:
            pr.parcel_id = parcel.id
            if d.get("address") and not parcel.address:
                parcel.address = d["address"]
            if d.get("postal_code") and not parcel.postal_code:
                parcel.postal_code = d["postal_code"]
            if d.get("municipality_name"):
                parcel.municipality_name = d["municipality_name"]
                parcel.province_name = d.get("province_name")
            if d.get("use") and not parcel.land_use:
                parcel.land_use = d["use"]
            if d.get("use") and str(d["use"]).lower().startswith("residencial"):
                parcel.is_residential = True
        out.append(pr)
    return out


def ensure_parcel_stub(db: Session, rc14: str, lon: float | None, lat: float | None, source: str, address: str | None = None) -> Parcel:
    p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc14))
    if p is None:
        p = Parcel(cadastral_ref=rc14, source=source, fetched_at=_now(), raw={}, abandonment_factors=[])
        db.add(p)
    if lon is not None and lat is not None and p.centroid is None:
        p.centroid = WKTElement(f"POINT({lon} {lat})", srid=4326)
        m = municipality_for_point(db, lon, lat)
        if m and not p.municipality_id:
            p.municipality_id = m.id
            p.municipality_name = p.municipality_name or m.name
            p.province_name = p.province_name or m.province_name
    if address and not p.address:
        p.address = address
    db.flush()
    return p


def fetch_parcel_details(db: Session, rc14: str, ctx: QueryContext | None = None, lon: float | None = None, lat: float | None = None) -> dict:
    """Consulta el Catastro para una RC. Devuelve estado por paso; nunca rellena huecos."""
    steps: dict[str, str] = {}
    epsg = utm_epsg_for(lon, lat) if lon is not None and lat is not None else 25830
    insp = CatastroInspire(ctx)
    ovc = CatastroOVC(ctx)
    try:
        try:
            parcels = insp.parcel_by_rc(rc14, epsg)
            if parcels:
                upsert_parcels(db, parcels, "catastro_wfs")
                steps["geometria"] = "ok"
            else:
                steps["geometria"] = "sin_datos"
        except SourceError as e:
            steps["geometria"] = f"error:{e.code}"
        try:
            bus = insp.buildings_by_rc(rc14, epsg)
            if bus:
                upsert_buildings(db, bus, "catastro_wfs")
            steps["edificios"] = "ok" if bus else "sin_datos"
        except SourceError as e:
            steps["edificios"] = f"error:{e.code}"
        try:
            res = ovc.dnprc(rc14)
            store_properties(db, res["properties"], "catastro_ovc")
            if res["list_only"]:
                for d in res["properties"][:20]:  # detalle de cada inmueble (límite prudente)
                    try:
                        sub = ovc.dnprc(d["cadastral_ref20"])
                        store_properties(db, sub["properties"], "catastro_ovc")
                    except SourceError:
                        break
            steps["datos_no_protegidos"] = "ok"
        except SourceNoData as e:
            steps["datos_no_protegidos"] = f"sin_datos:{e.detail}"
        except SourceError as e:
            steps["datos_no_protegidos"] = f"error:{e.code}"
    finally:
        insp.close()
        ovc.close()
    p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc14))
    if p:
        if p.municipality_id is None and p.centroid is not None:
            c = to_shape(p.centroid)
            m = municipality_for_point(db, c.x, c.y)
            if m:
                p.municipality_id = m.id
        aggregate_parcel(db, p)
        score_parcel(db, p)
    db.commit()
    return steps


def enrich_parcel_ovc(db: Session, p: Parcel, ctx: QueryContext | None = None, max_units: int = 40) -> str:
    """Datos no protegidos de cada inmueble de la parcela (Consulta_DNPRC del Catastro): uso, superficie,
    año, planta/puerta y desglose de construcciones. Marca el resultado en parcels.raw['ovc_detalle'].
    Devuelve 'ok', 'sin_datos' o 'error:<código>'. SourceUnreachable se propaga para cortar la tanda."""
    ovc = CatastroOVC(ctx)
    status = "ok"
    try:
        try:
            res = ovc.dnprc(p.cadastral_ref)
            store_properties(db, res["properties"], "catastro_ovc")
            if res["list_only"]:
                for d in res["properties"][:max_units]:
                    sub = ovc.dnprc(d["cadastral_ref20"])
                    store_properties(db, sub["properties"], "catastro_ovc")
        except SourceNoData:
            status = "sin_datos"
        except SourceUnreachable:
            raise
        except SourceError as e:
            status = f"error:{e.code}"
    finally:
        ovc.close()
    raw = dict(p.raw or {})
    raw["ovc_detalle"] = {"status": status, "at": _now().isoformat()}
    p.raw = raw
    db.commit()
    return status


def lookup_at(db: Session, lon: float, lat: float, ctx: QueryContext | None = None) -> dict:
    # 1. Local
    pt = func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)
    local = db.scalar(select(Parcel).where(func.ST_Contains(Parcel.geom, pt)).limit(1))
    if local:
        return {"parcel": parcel_to_dict(db, local), "source": "local", "approximate": False, "catastro_unreachable": False}
    # 2. Catastro
    ovc = CatastroOVC(ctx)
    try:
        hits = ovc.rc_at(lon, lat)
        if hits:
            h = hits[0]
            p = ensure_parcel_stub(db, h["cadastral_ref"], h["lon"] or lon, h["lat"] or lat, "catastro_ovc", h.get("address"))
            db.commit()
            steps = fetch_parcel_details(db, p.cadastral_ref, ctx, lon, lat)
            return {"parcel": parcel_to_dict(db, p), "source": "catastro", "approximate": False, "catastro_unreachable": False, "steps": steps}
        return {"parcel": None, "source": "catastro", "message": "Sin referencia catastral en ese punto"}
    except SourceNoData as e:
        return {"parcel": None, "source": "catastro", "message": e.detail, "catastro_unreachable": False}
    except SourceError as e:
        unreachable = e
    finally:
        ovc.close()
    # 3. CartoCiudad (portal más cercano) + aviso para consulta desde el navegador
    cc = CartoCiudad(ctx)
    try:
        r = cc.reverse(lon, lat)
    except SourceError:
        r = None
    finally:
        cc.close()
    result = {"parcel": None, "source": "cartociudad", "approximate": True, "catastro_unreachable": True, "catastro_error": str(unreachable)}
    if r and r.get("cadastral_ref"):
        p = ensure_parcel_stub(db, r["cadastral_ref"], r["lng"], r["lat"], "cartociudad", f"{r.get('street_type') or ''} {r['label']}, {r['portal'] or ''}".strip())
        if r.get("postal_code"):
            p.postal_code = p.postal_code or r["postal_code"]
        db.commit()
        result["parcel"] = parcel_to_dict(db, p)
        result["nearest_portal"] = r
    return result


def ingest_relay(db: Session, kind: str, payload: dict, actor: str | None, lon: float | None = None, lat: float | None = None) -> dict:
    """Procesa una respuesta ORIGINAL del Catastro obtenida por el navegador del usuario."""
    log_source_query("catastro_ovc", kind, {"lon": lon, "lat": lat}, True, 200, via="browser_relay", ctx=QueryContext(actor=actor, purpose="consulta interactiva"))
    if kind == "Consulta_RCCOOR":
        hits = parse_rccoor(payload)
        out = []
        for h in hits:
            p = ensure_parcel_stub(db, h["cadastral_ref"], h["lon"] or lon, h["lat"] or lat, "catastro_ovc_relay", h.get("address"))
            out.append(p)
        db.commit()
        return {"parcels": [parcel_to_dict(db, p) for p in out]}
    if kind == "Consulta_DNPRC":
        res = parse_dnprc(payload)
        for d in res["properties"]:
            ensure_parcel_stub(db, d["cadastral_ref14"], lon, lat, "catastro_ovc_relay", d.get("address"))
        props = store_properties(db, res["properties"], "catastro_ovc_relay", payload)
        for rc14 in {d["cadastral_ref14"] for d in res["properties"]}:
            p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc14))
            if p:
                aggregate_parcel(db, p)
                score_parcel(db, p)
        db.commit()
        return {"properties": len(props), "list_only": res["list_only"], "rcs": [d["cadastral_ref20"] for d in res["properties"]]}
    raise ValueError("Tipo de respuesta no admitido")


def parcel_to_dict(db: Session, p: Parcel, with_geom: bool = True) -> dict:
    props = db.scalars(select(Property).where(Property.cadastral_ref14 == p.cadastral_ref).order_by(Property.cadastral_ref20)).all()
    bs = db.scalars(select(Building).where(Building.cadastral_ref == p.cadastral_ref)).all()
    c = to_shape(p.centroid) if p.centroid is not None else None
    geom = mapping(to_shape(p.geom)) if (with_geom and p.geom is not None) else None
    from app.models import Case

    case = db.scalar(select(Case).where(Case.parcel_id == p.id, Case.deleted_at.is_(None)).limit(1))
    return {
        "id": str(p.id),
        "cadastral_ref": p.cadastral_ref,
        "address": p.address,
        "postal_code": p.postal_code,
        "municipality_id": str(p.municipality_id) if p.municipality_id else None,
        "municipality_name": p.municipality_name,
        "province_name": p.province_name,
        "area_m2": p.area_m2,
        "built_area_m2": p.built_area_m2,
        "land_use": p.land_use,
        "is_residential": p.is_residential,
        "year_built": p.year_built,
        "worst_condition": p.worst_condition,
        "n_buildings": p.n_buildings,
        "n_dwellings": p.n_dwellings,
        "floors_max": p.floors_max,
        "process_status": p.process_status,
        "discard_reason": p.discard_reason,
        "abandonment": {"score": p.abandonment_score, "level": p.abandonment_level, "confidence": p.abandonment_confidence, "factors": p.abandonment_factors or []},
        "source": p.source,
        "fetched_at": p.fetched_at.isoformat() if p.fetched_at else None,
        "lon": c.x if c else None,
        "lat": c.y if c else None,
        "geometry": geom,
        "properties": [
            {
                "cadastral_ref20": x.cadastral_ref20,
                "class": x.property_class,
                "address": x.address,
                "stair": x.stair,
                "floor": x.floor,
                "door": x.door,
                "use": x.use,
                "built_area_m2": x.built_area_m2,
                "participation_pct": x.participation_pct,
                "year_built": x.year_built,
                "constructions": x.constructions,
                "source": x.source,
            }
            for x in props
        ],
        "buildings": [
            {
                "inspire_id": b.inspire_id,
                "condition": b.condition_of_construction,
                "year_built": b.year_built,
                "current_use": b.current_use,
                "n_dwellings": b.n_dwellings,
                "floors_above_ground": b.floors_above_ground,
                "official_area_m2": b.official_area_m2,
            }
            for b in bs
        ],
        "case_id": str(case.id) if case else None,
        "links": {
            "sede_catastro": f"https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCListaBienes.aspx?rc1={p.cadastral_ref[:7]}&rc2={p.cadastral_ref[7:14]}",
        },
    }
