"""Parser en streaming de GML INSPIRE del Catastro (CadastralParcel y Building).

Funciona igual para respuestas WFS (wfs:member) y para los ficheros GML de las descargas
ATOM. Independiente de prefijos de espacio de nombres (se compara por nombre local).
Las coordenadas se transforman a EPSG:4326 (lon, lat) con pyproj.
"""
from __future__ import annotations

import io
import re
from collections.abc import Iterator
from datetime import date
from functools import lru_cache
from typing import IO

from lxml import etree
from pyproj import Transformer
from shapely.geometry import MultiPolygon, Polygon, mapping
from shapely.validation import make_valid

EPSG_RE = re.compile(r"(?:EPSG(?:/0/|::|:))(\d+)", re.I)
LATLON_CRS = {4326, 4258, 4081, 4083}  # geográficos: orden lat/lon en GML 3.2 con URI EPSG


def _local(tag) -> str:
    return etree.QName(tag).localname if isinstance(tag, str) else ""


def _epsg(srs: str | None) -> int | None:
    if not srs:
        return None
    m = EPSG_RE.search(srs)
    return int(m.group(1)) if m else None


@lru_cache(maxsize=16)
def _transformer(epsg: int) -> Transformer:
    return Transformer.from_crs(epsg, 4326, always_xy=True)


def _coords(text: str, dim: int, epsg: int) -> list[tuple[float, float]]:
    vals = [float(v) for v in text.split()]
    pts = [(vals[i], vals[i + 1]) for i in range(0, len(vals) - dim + 1, dim)]
    if epsg in LATLON_CRS:
        pts = [(y, x) for x, y in pts]  # lat,lon -> lon,lat
        return pts
    t = _transformer(epsg)
    xs, ys = t.transform([p[0] for p in pts], [p[1] for p in pts])
    return list(zip(xs, ys))


def _ring(el, epsg: int) -> list[tuple[float, float]] | None:
    for d in el.iter():
        ln = _local(d.tag)
        if ln == "posList":
            dim = int(d.get("srsDimension") or 2)
            return _coords(d.text or "", dim, epsg)
        if ln == "pos":  # anillo expresado con gml:pos sucesivos
            ps = [p.text for p in el.iter() if _local(p.tag) == "pos"]
            return _coords(" ".join(ps), 2, epsg)
    return None


def geometry_of(el, default_epsg: int = 25830) -> MultiPolygon | None:
    polys: list[Polygon] = []
    for node in el.iter():
        ln = _local(node.tag)
        if ln not in ("Polygon", "PolygonPatch"):
            continue
        epsg = default_epsg
        anc = node
        while anc is not None:
            e = _epsg(anc.get("srsName"))
            if e:
                epsg = e
                break
            anc = anc.getparent()
        ext, holes = None, []
        for child in node:
            cl = _local(child.tag)
            if cl == "exterior":
                ext = _ring(child, epsg)
            elif cl == "interior":
                r = _ring(child, epsg)
                if r and len(r) >= 4:
                    holes.append(r)
        if ext and len(ext) >= 4:
            polys.append(Polygon(ext, holes))
    if not polys:
        return None
    mp = MultiPolygon(polys)
    if not mp.is_valid:
        fixed = make_valid(mp)
        parts = [g for g in getattr(fixed, "geoms", [fixed]) if isinstance(g, (Polygon, MultiPolygon))]
        flat: list[Polygon] = []
        for g in parts:
            flat.extend(g.geoms if isinstance(g, MultiPolygon) else [g])
        mp = MultiPolygon(flat) if flat else None
    return mp


def _text(el, localname: str) -> str | None:
    for d in el.iter():
        if _local(d.tag) == localname:
            return (d.text or "").strip() or None
    return None


def _year(s: str | None) -> int | None:
    if not s:
        return None
    m = re.match(r"(\d{4})", s)
    if not m:
        return None
    y = int(m.group(1))
    return y if 1000 <= y <= date.today().year else None


def _int(s: str | None) -> int | None:
    try:
        return int(float(s)) if s not in (None, "") else None
    except ValueError:
        return None


def _float(s: str | None) -> float | None:
    try:
        return float(s) if s not in (None, "") else None
    except ValueError:
        return None


def parse_parcel(el, default_epsg: int = 25830) -> dict | None:
    rc = _text(el, "nationalCadastralReference")
    local_id = None
    for d in el.iter():
        if _local(d.tag) == "inspireId":
            local_id = _text(d, "localId")
            break
    rc = rc or local_id
    if not rc:
        return None
    geom = geometry_of(el, default_epsg)
    return {
        "cadastral_ref": rc[:14],
        "inspire_local_id": local_id,
        "label": _text(el, "label"),
        "area_m2": _float(_text(el, "areaValue")),
        "geometry": geom,
        "raw": {"beginLifespanVersion": _text(el, "beginLifespanVersion")},
    }


def parse_building(el, default_epsg: int = 25830) -> dict | None:
    local_id = None
    for d in el.iter():
        if _local(d.tag) == "inspireId":
            local_id = _text(d, "localId")
            break
    gid = el.get("{http://www.opengis.net/gml/3.2}id") or local_id
    if not (local_id or gid):
        return None
    # dateOfConstruction / DateOfEvent / beginning|end
    year = None
    for d in el.iter():
        if _local(d.tag) == "dateOfConstruction":
            year = _year(_text(d, "beginning")) or _year(_text(d, "end")) or _year(_text(d, "anyPoint"))
            break
    area = None
    for d in el.iter():
        if _local(d.tag) == "OfficialArea":
            area = _float(_text(d, "value"))
            break
    return {
        "inspire_id": gid,
        "cadastral_ref": (local_id or "")[:14] or None,
        "condition_of_construction": _text(el, "conditionOfConstruction"),
        "year_built": year,
        "current_use": _text(el, "currentUse"),
        "n_dwellings": _int(_text(el, "numberOfDwellings")),
        "n_building_units": _int(_text(el, "numberOfBuildingUnits")),
        "floors_above_ground": _int(_text(el, "numberOfFloorsAboveGround")),
        "official_area_m2": area,
        "geometry": geometry_of(el, default_epsg),
    }


def iter_features(source: bytes | IO[bytes], feature: str, default_epsg: int = 25830) -> Iterator[dict]:
    """feature: 'CadastralParcel' | 'Building'. Itera sin cargar el fichero entero."""
    stream = io.BytesIO(source) if isinstance(source, (bytes, bytearray)) else source
    parse = parse_parcel if feature == "CadastralParcel" else parse_building
    for _, el in etree.iterparse(stream, events=("end",), tag=f"{{*}}{feature}", huge_tree=True, recover=True):
        try:
            item = parse(el, default_epsg)
        finally:
            el.clear()
            while el.getprevious() is not None:
                del el.getparent()[0]
        if item:
            yield item


def geom_to_geojson(g) -> dict | None:
    return mapping(g) if g is not None else None
