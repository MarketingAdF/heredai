"""Catastro – Servicios INSPIRE (WFS y descargas ATOM) de parcelas (CP) y edificios (BU).

Documentación oficial: https://www.catastro.hacienda.gob.es/webinspire/index.html
  WFS CP: https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx
  WFS BU: https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx
    - consultas almacenadas: STOREDQUERIE_ID=GetParcel&refcat=RC14 (CP),
      STOREDQUERIE_ID=GetBuildingByParcel&refcat=RC14 (BU)  [grafía oficial del Catastro]
    - por recuadro: typenames=CP:CadastralParcel|BU:Building&bbox=minx,miny,maxx,maxy&SRSname=EPSG::258xx
      El Catastro limita la superficie del recuadro: se trocea en teselas (WFS_TILE_M).
  ATOM: https://www.catastro.hacienda.gob.es/INSPIRE/CadastralParcels/ES.SDGC.CP.atom.xml
        https://www.catastro.hacienda.gob.es/INSPIRE/Buildings/ES.SDGC.BU.atom.xml
    Feed nacional -> feed por provincia -> ZIP por municipio con GML. Es la vía recomendada
    para importar un municipio completo (una descarga en lugar de miles de peticiones).
Licencia: datos catastrales no protegidos, reutilización con atribución
("Dirección General del Catastro"), ver condiciones en la Sede Electrónica.
No incluye País Vasco ni Navarra (catastros forales).
"""
from __future__ import annotations

import io
import re
import tempfile
import unicodedata
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass

from lxml import etree

from app.connectors.base import HttpSource, SourceBadResponse
from app.connectors.inspire_gml import iter_features
from app.core.config import get_settings

WFS_CP = "https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx"
WFS_BU = "https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx"
ATOM_CP = "https://www.catastro.hacienda.gob.es/INSPIRE/CadastralParcels/ES.SDGC.CP.atom.xml"
ATOM_BU = "https://www.catastro.hacienda.gob.es/INSPIRE/Buildings/ES.SDGC.BU.atom.xml"
WFS_TILE_M = 500  # lado máximo del recuadro por petición WFS (m)


def utm_epsg_for(lon: float, lat: float) -> int:
    """ETRS89/UTM adecuado para la Península y Baleares; REGCAN95/UTM28 en Canarias."""
    if lat < 30:
        return 4083  # REGCAN95 / UTM 28N
    if lon < -6:
        return 25829
    if lon < 0:
        return 25830
    return 25831


def normalize_name(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().upper()
    return re.sub(r"[^A-Z0-9]", "", s)


@dataclass
class AtomEntry:
    title: str
    links: list[str]
    code: str | None  # código de municipio del Catastro (5 dígitos) si aparece en el título


def parse_atom(xml: bytes) -> list[AtomEntry]:
    root = etree.fromstring(xml)
    out = []
    for e in root.iter("{http://www.w3.org/2005/Atom}entry"):
        title = (e.findtext("{http://www.w3.org/2005/Atom}title") or "").strip()
        links = [l.get("href") for l in e.iter("{http://www.w3.org/2005/Atom}link") if l.get("href")]
        m = re.match(r"^\s*(\d{5})", title)
        out.append(AtomEntry(title=title, links=links, code=m.group(1) if m else None))
    return out


def _first_zip(entry: AtomEntry) -> str | None:
    return next((l for l in entry.links if l.lower().endswith(".zip")), None)


class CatastroInspire(HttpSource):
    key = "catastro_inspire"
    max_retries = 1

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.min_interval_s = get_settings().catastro_min_interval_s

    # ---------- WFS ----------
    def parcel_by_rc(self, rc14: str, epsg: int = 25830) -> list[dict]:
        r = self.request(
            WFS_CP,
            {"service": "wfs", "version": "2.0.0", "request": "GetFeature", "STOREDQUERIE_ID": "GetParcel", "refcat": rc14, "srsname": f"EPSG::{epsg}"},
            "WFS_CP_GetParcel",
        )
        return list(iter_features(r.content, "CadastralParcel", epsg))

    def buildings_by_rc(self, rc14: str, epsg: int = 25830) -> list[dict]:
        r = self.request(
            WFS_BU,
            {"service": "wfs", "version": "2.0.0", "request": "GetFeature", "STOREDQUERIE_ID": "GetBuildingByParcel", "refcat": rc14, "srsname": f"EPSG::{epsg}"},
            "WFS_BU_GetBuildingByParcel",
        )
        return list(iter_features(r.content, "Building", epsg))

    def _bbox_tiles(self, bbox_utm: tuple[float, float, float, float]) -> Iterator[tuple[float, float, float, float]]:
        minx, miny, maxx, maxy = bbox_utm
        x = minx
        while x < maxx:
            y = miny
            while y < maxy:
                yield (x, y, min(x + WFS_TILE_M, maxx), min(y + WFS_TILE_M, maxy))
                y += WFS_TILE_M
            x += WFS_TILE_M

    def features_in_bbox(self, feature: str, bbox_utm: tuple[float, float, float, float], epsg: int) -> Iterator[dict]:
        url, typename = (WFS_CP, "CP:CadastralParcel") if feature == "CadastralParcel" else (WFS_BU, "BU:Building")
        seen: set[str] = set()
        for t in self._bbox_tiles(bbox_utm):
            r = self.request(
                url,
                {
                    "service": "wfs",
                    "version": "2.0.0",
                    "request": "GetFeature",
                    "typenames": typename,
                    "bbox": ",".join(f"{v:.2f}" for v in t),
                    "SRSname": f"EPSG::{epsg}",
                },
                f"WFS_{feature}_bbox",
            )
            if b"ExceptionReport" in r.content[:2000]:
                raise SourceBadResponse(self.key, r.text[:300])
            for f in iter_features(r.content, feature, epsg):
                fid = f.get("cadastral_ref") if feature == "CadastralParcel" else f.get("inspire_id")
                if fid and fid not in seen:
                    seen.add(fid)
                    yield f

    # ---------- ATOM ----------
    def province_feed_url(self, province_code: str, theme: str = "CP") -> str | None:
        top = ATOM_CP if theme == "CP" else ATOM_BU
        entries = parse_atom(self.request(top, {}, f"ATOM_{theme}_nacional").content)
        for e in entries:
            for l in e.links:
                if re.search(rf"atom_{province_code}\.xml$", l) or re.search(rf"/{province_code}/[^/]*\.xml$", l):
                    return l
        return None

    def municipality_zip_url(self, province_code: str, municipality_name: str, theme: str = "CP", cadastre_code: str | None = None) -> tuple[str, str] | None:
        feed = self.province_feed_url(province_code, theme)
        if not feed:
            return None
        entries = parse_atom(self.request(feed, {}, f"ATOM_{theme}_provincia_{province_code}").content)
        target = normalize_name(municipality_name)
        for e in entries:
            z = _first_zip(e)
            if not z:
                continue
            if cadastre_code and e.code == cadastre_code:
                return z, e.code or ""
            title_name = normalize_name(re.sub(r"^\s*\d{5}\s*-?\s*", "", e.title))
            if title_name == target:
                return z, e.code or ""
        return None

    def download_municipality(self, zip_url: str, feature: str, default_epsg: int) -> Iterator[dict]:
        """Descarga el ZIP del municipio a disco temporal y recorre el GML en streaming."""
        with tempfile.TemporaryFile() as tmp:
            r = self.request(zip_url, {}, f"ATOM_zip_{feature}")
            tmp.write(r.content)
            tmp.seek(0)
            with zipfile.ZipFile(tmp) as zf:
                wanted = "cadastralparcel" if feature == "CadastralParcel" else "building."
                names = [n for n in zf.namelist() if n.lower().endswith(".gml") and wanted in n.lower()]
                for n in names:
                    with zf.open(n) as fh:
                        yield from iter_features(io.BufferedReader(fh), feature, default_epsg)
