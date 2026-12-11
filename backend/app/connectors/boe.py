"""BOE – API de datos abiertos (https://www.boe.es/datosabiertos/api/).

Endpoints usados (probados en vivo):
  /datosabiertos/api/boe/sumario/AAAAMMDD   (Accept: application/json) -> sumario del día;
      404 los días sin BOE (domingos).
  /diario_boe/xml.php?id=BOE-B-...          -> documento en XML (metadatos + <texto>).
Reutilización permitida citando la fuente (aviso legal del BOE).

Solo interesan, de la sección V-B (otros anuncios oficiales) y IV (Administración de Justicia):
- declaración de heredero abintestato a favor de la Administración (art. 20 bis Ley 33/2003): una
  persona fallecida sin herederos conocidos; el anuncio llama a quien tenga mejor derecho;
- procedimientos de investigación patrimonial (arts. 45-47 Ley 33/2003): inmuebles cuyo titular se
  desconoce;
- edictos a herencias yacentes o herederos desconocidos.
"""
from __future__ import annotations

import re
import unicodedata
from datetime import date
from typing import Any, Iterator

from app.connectors.base import HttpSource, SourceBadResponse, SourceNoData

API = "https://www.boe.es/datosabiertos/api/boe/sumario"
DOC_XML = "https://www.boe.es/diario_boe/xml.php"
DOC_HTML = "https://www.boe.es/diario_boe/txt.php?id="

SECTIONS = ("4", "5B")


def norm(s: str) -> str:
    return unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()


def classify_title(title: str) -> str | None:
    t = norm(title)
    if "abintestato" in t or "ab intestato" in t:
        return "abintestato"
    if "herencia yacente" in t or "herederos desconocidos" in t or "ignorados herederos" in t:
        return "herencia_yacente"
    if "investigacion" in t and ("titularidad" in t or "patrimonial" in t or "propiedad" in t):
        return "investigacion"
    return None


def phase_of(title: str) -> str:
    t = norm(title)
    if "subasta" in t or "enajenacion" in t:
        return "subasta"  # venta de bienes que el Estado ya heredó o adquirió
    if "caducidad" in t:
        return "caducidad"
    if "incoacion" in t or "inicio" in t:
        return "incoacion"
    if "resolucion" in t or "declara" in t:
        return "resolucion"
    return "otro"


def _as_list(v: Any) -> list:
    if v is None:
        return []
    return v if isinstance(v, list) else [v]


def iter_items(sumario: dict) -> Iterator[dict]:
    """Recorre el sumario y devuelve los anuncios de las secciones de interés con su departamento."""

    def walk(node: Any, dep: str | None) -> Iterator[tuple[str | None, dict]]:
        if isinstance(node, dict):
            if "identificador" in node and "titulo" in node:
                yield dep, node
                return
            if "codigo" in node and "nombre" in node and ("item" in node or "epigrafe" in node):
                dep = node["nombre"]
            for v in node.values():
                yield from walk(v, dep)
        elif isinstance(node, list):
            for v in node:
                yield from walk(v, dep)

    for diario in _as_list(sumario.get("diario")):
        for sec in _as_list(diario.get("seccion")):
            if sec.get("codigo") not in SECTIONS:
                continue
            for dep, it in walk(sec, None):
                pdf = it.get("url_pdf")
                yield {
                    "id": it["identificador"],
                    "title": it.get("titulo") or "",
                    "section": sec.get("codigo"),
                    "department": dep,
                    "url_html": it.get("url_html") or DOC_HTML + it["identificador"],
                    "url_pdf": pdf.get("texto") if isinstance(pdf, dict) else pdf,
                }


# --- Extracción de campos publicados -------------------------------------------------------------

RC20 = r"\d{7}[A-Z]{2}\d{4}[A-Z]\d{4}[A-Z]{2}|\d{5}[A-Z]\d{3}\d{5}\d{4}[A-Z]{2}"
RC14 = r"\d{7}[A-Z]{2}\d{4}[A-Z]|\d{5}[A-Z]\d{3}\d{5}"
RC_RE = re.compile(rf"\b(?:{RC20}|{RC14})\b")
ID_RE = re.compile(r"\b(?:con\s+)?(?:N\.?\s?I\.?\s?F|D\.?\s?N\.?\s?I|N\.?I\.?E)\b\.?:?\s*[\w*.\- ]{0,16}", re.I)
TREAT_RE = re.compile(r"^(?:D\.ª|Dª|Dña\.?|D\.|Don|Doña)\s+", re.I)
URBAN_RE = re.compile(r"\b(urbana|vivienda|piso|casa|edificio|local|calle|c/|avda|avenida|plaza|pza|travesia|carretera|rua|rúa|n\.?º|numero|número)\b", re.I)


def strip_ids(s: str) -> str:
    """Elimina números de identificación (aunque estén parcialmente ocultos): no se guardan."""
    return re.sub(r"\s{2,}", " ", ID_RE.sub("", s)).strip(" ,;.-")


def _label(lines: list[str], *labels: str) -> str | None:
    for ln in lines:
        n = norm(ln)
        for lab in labels:
            lab = norm(lab)
            if n.startswith(lab):
                v = ln.split(":", 1)[1] if ":" in ln else ln[len(lab):]
                v = strip_ids(v).strip(" .")
                if v:
                    return v[:300]
    return None


def text_lines(xml: str) -> list[str]:
    m = re.search(r"<texto>(.*)</texto>", xml, re.S)
    body = m.group(1) if m else xml
    body = re.sub(r"<[^>]+>", "\n", body)
    body = (body.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
            .replace("&quot;", '"').replace("&#39;", "'").replace("&nbsp;", " "))
    return [re.sub(r"\s+", " ", ln).strip() for ln in body.split("\n") if ln.strip()]


def _cut_linderos(item: str) -> str:
    """Quita la descripción de los linderos (fincas vecinas) del texto del bien."""
    n = norm(item)
    cut = n.find("sus linderos")
    if cut < 0:
        cut = n.find("linderos")
    return item[:cut].rstrip(" .;,") + "." if cut > 0 else item


def extract(kind: str, lines: list[str], title: str = "") -> dict:
    """Campos que el anuncio publica. Si un campo no aparece con su etiqueta, se deja vacío."""
    full = "\n".join(lines)
    out: dict[str, Any] = {}
    out["expediente"] = _label(lines, "n.º de expediente", "nº de expediente", "n.o de expediente", "no de expediente", "numero de expediente", "expediente")
    causante = _label(lines, "causante")
    if not causante:
        m = re.search(r"heredera? abintestato (?:a favor de la Administraci[oó]n General del Estado )?(?:de |a )?([A-ZÁÉÍÓÚÑÜ][A-ZÁÉÍÓÚÑÜ .'-]{6,80})(?:,|\.|\s+en\s)", full)
        causante = m.group(1).strip() if m else None
    if not causante:
        # «… en relación con el causante JULIO EJEMPLO EJEMPLO con NIF …, fallecido …»
        m = re.search(r"(?:el|la) causante,?\s+(?:D\.ª|Dña\.?|D\.|don|doña)?\s*([A-ZÁÉÍÓÚÑÜ][\wÁÉÍÓÚÑÜáéíóúñü .'-]{5,80}?)(?=\s*,|\s+con\s+(?:N\.?I\.?F|D\.?N\.?I)|\s+fallecid|\s+y\s+)", full)
        causante = m.group(1).strip() if m else None
    if not causante and title:
        # Redacción de las comunidades autónomas: «… como heredera abintestato de Nombre Apellidos.»
        m = re.search(r"abintestato\s+(?:de|del causante|de la causante)\s+(?!la\s|el\s)(?:D\.ª|Dña\.?|D\.|don|doña)?\s*([A-ZÁÉÍÓÚÑÜ][^.;:]{4,80}?)\.?\s*$", title.strip())
        causante = m.group(1).strip() if m else None
    if causante:
        causante = TREAT_RE.sub("", strip_ids(causante)).strip(" ,.")
    out["causante"] = causante or None
    fecha = _label(lines, "lugar y fecha de fallecimiento", "fecha y lugar de fallecimiento", "fecha del fallecimiento", "fecha de fallecimiento")
    lugar = _label(lines, "lugar del fallecimiento", "lugar de fallecimiento", "lugar:")
    out["fallecimiento"] = " · ".join(x for x in (fecha, lugar) if x) or None
    if not out["fallecimiento"]:
        m = re.search(r"fallecid[oa](?:\s+en\s+estado\s+de\s+\w+)?\s+en\s+([^,]+?),?\s+el\s+(\d{1,2}\s+de\s+\w+\s+de\s+\d{4})", full)
        if m:
            out["fallecimiento"] = f"{m.group(2)} · {m.group(1)}"
    if not out["fallecimiento"]:
        m = re.search(r"falleci[óo]\s+(?:el\s+)?(\d{1,2}\s+de\s+\w+\s+de\s+\d{4})(?:\s+en\s+([^,;]+?(?:\s*\([^)]*\))?))?(?=[,;.]|\s+con\s)", full)
        if m:
            out["fallecimiento"] = " · ".join(x for x in (m.group(1), m.group(2)) if x)
    out["ultimo_domicilio"] = _label(lines, "ultimo domicilio", "último domicilio", "domicilio")
    if not out["ultimo_domicilio"]:
        m = re.search(r"[úu]ltimo domicilio(?:,\s*seg[úu]n[^,]*,)?\s+en\s+(.+?)(?=,\s*datos|\.\s|\.$|;)", full)
        if m:
            out["ultimo_domicilio"] = strip_ids(m.group(1))[:300]

    # Bienes: líneas de la relación de bienes (tras «siguientes:») y párrafos que describen fincas.
    bienes: list[str] = []
    started = False
    stop = ("procede", "en consecuencia", "de acuerdo con", "de conformidad", "en el plazo", "lo que se hace", "una vez publicado", "linderos")
    for ln in lines:
        n = norm(ln)
        if not started:
            if any(k in n for k in ("son los siguientes", "bienes inmuebles", "siguiente inmueble", "siguiente parcela", "siguiente finca", "siguientes inmuebles", "siguientes fincas")):
                started = True
                tail = ln.split(":", 1)[1].strip() if ":" in ln else ""
                if tail and ("finca" in norm(tail) or RC_RE.search(tail)):
                    bienes.append(strip_ids(tail)[:400])
            continue
        is_rc_line = n.startswith("referencia catastral") or n.startswith("ref. catastral")
        looks = ("finca" in n or "vivienda" in n or "inmueble" in n or "parcela" in n or "piso" in n or "local" in n
                 or "solar" in n or ln.startswith(("·", "-", "•")) or re.match(r"^\d+[.)º]\s", ln))
        if is_rc_line and bienes:
            bienes[-1] = (bienes[-1] + " · " + ln)[:500]
        elif looks and not (ln.rstrip().endswith(":") and len(ln) < 90) and not n.startswith(("norte", "sur", "este", "oeste", "-norte", "-sur", "-este", "-oeste")):
            bienes.append(strip_ids(_cut_linderos(ln.lstrip("·-• ").strip()))[:500])
        if any(k in n for k in stop) and bienes:
            break
        if len(bienes) >= 40:
            break
    if kind == "investigacion" and not bienes:
        for ln in lines:
            if norm(ln).startswith("finca") or "referencia catastral" in norm(ln):
                bienes.append(strip_ids(_cut_linderos(ln))[:500])
                break
    out["bienes"] = bienes

    # Referencias catastrales del inmueble afectado (se excluyen las de los linderos).
    cut = len(full)
    for kw in ("linderos", "lindero", "colinda"):
        i = norm(full).find(kw)
        if i >= 0:
            cut = min(cut, i)
    out["referencias_catastrales"] = list(dict.fromkeys(RC_RE.findall(full[:cut])))
    out["referencias_colindantes"] = [r for r in dict.fromkeys(RC_RE.findall(full[cut:])) if r not in out["referencias_catastrales"]]
    return out


def is_urban(desc: str) -> bool:
    n = norm(desc)
    if "rustica" in n or "poligono" in n:
        return False
    return bool(URBAN_RE.search(desc))


class BOE(HttpSource):
    key = "boe"
    min_interval_s = 1.0

    def sumario(self, d: date) -> dict | None:
        """Sumario del día, o None si ese día no hubo BOE (404)."""
        url = f"{API}/{d:%Y%m%d}"
        try:
            r = self.request(url, None, "sumario", headers={"Accept": "application/json"})
        except SourceBadResponse as e:
            if e.status_code == 404:
                return None
            raise
        try:
            return r.json()["data"]["sumario"]
        except (ValueError, KeyError) as e:
            raise SourceBadResponse(self.key, f"Sumario {d} sin el formato esperado") from e

    def document(self, boe_id: str) -> list[str]:
        r = self.request(DOC_XML, {"id": boe_id}, "documento")
        lines = text_lines(r.text)
        if not lines:
            raise SourceNoData(self.key, f"{boe_id} sin texto")
        return lines
