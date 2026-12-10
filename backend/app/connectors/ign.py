"""IGN – Servicio WFS INSPIRE de Unidades Administrativas (límites municipales).

Documentación: https://www.ign.es/wfs-inspire/unidades-administrativas?service=WFS&request=GetCapabilities
Licencia: CC BY 4.0 (scne.es). Atribución: "© Instituto Geográfico Nacional".
Probado en vivo: GetFeature con FILTER PropertyIsLike sobre au:nationalCode y salida
application/geo+json (provincia de León: 211 municipios, ~5 MB, <2 s).
"""
from __future__ import annotations

from dataclasses import dataclass

from app.connectors.base import HttpSource, SourceBadResponse
from app.core.config import get_settings
from app.core.territory_codes import PROVINCES

AU_WFS = "https://www.ign.es/wfs-inspire/unidades-administrativas"


@dataclass
class MunicipalityBoundary:
    national_code: str
    ine_code: str
    name: str
    province_code: str
    ccaa_code: str
    geometry: dict  # GeoJSON (EPSG:4326, orden lon/lat)


def _name_of(props: dict) -> str:
    try:
        gn = props["name"]["GeographicalName"]
        if isinstance(gn, list):
            gn = gn[0]
        sp = gn["spelling"]["SpellingOfName"]
        if isinstance(sp, list):
            sp = sp[0]
        return sp["text"]
    except (KeyError, TypeError, IndexError):
        return props.get("nationalCode", "")


def parse_au_geojson(data: dict) -> list[MunicipalityBoundary]:
    out: list[MunicipalityBoundary] = []
    for f in data.get("features", []):
        p = f.get("properties") or {}
        nc = p.get("nationalCode") or ""
        level = ((p.get("nationalLevel") or {}).get("href") or "")
        if len(nc) != 11 or not level.endswith("4thOrder"):
            continue
        out.append(
            MunicipalityBoundary(
                national_code=nc,
                ine_code=nc[6:],
                name=_name_of(p),
                province_code=nc[4:6],
                ccaa_code=nc[2:4],
                geometry=f.get("geometry"),
            )
        )
    return out


class IGNAdministrativeUnits(HttpSource):
    key = "ign_au"

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.min_interval_s = get_settings().ign_min_interval_s

    def _get(self, fes_filter: str, operation: str) -> dict:
        params = {
            "service": "WFS",
            "version": "2.0.0",
            "request": "GetFeature",
            "typeNames": "au:AdministrativeUnit",
            "outputFormat": "application/geo+json",
            "srsName": "EPSG:4326",
            "FILTER": fes_filter,
        }
        r = self.request(AU_WFS, params, operation)
        try:
            return r.json()
        except ValueError as e:
            raise SourceBadResponse(self.key, f"Respuesta no JSON: {e}") from e

    def municipalities_of_province(self, province_code: str) -> list[MunicipalityBoundary]:
        ccaa = PROVINCES[province_code][1]
        prefix = f"34{ccaa}{province_code}{province_code}"
        flt = (
            '<Filter xmlns="http://www.opengis.net/fes/2.0">'
            '<PropertyIsLike wildCard="*" singleChar="." escapeChar="!">'
            f"<ValueReference>au:nationalCode</ValueReference><Literal>{prefix}*</Literal>"
            "</PropertyIsLike></Filter>"
        )
        return parse_au_geojson(self._get(flt, f"municipios_provincia_{province_code}"))

    def municipality(self, national_code: str) -> MunicipalityBoundary | None:
        flt = (
            '<Filter xmlns="http://www.opengis.net/fes/2.0"><PropertyIsEqualTo>'
            f"<ValueReference>au:nationalCode</ValueReference><Literal>{national_code}</Literal>"
            "</PropertyIsEqualTo></Filter>"
        )
        items = parse_au_geojson(self._get(flt, "municipio"))
        return items[0] if items else None
