"""Dirección General del Catastro – Servicios web OVC de datos NO protegidos (JSON).

Documentación oficial: https://www.catastro.hacienda.gob.es/ws/Webservices_Libres.pdf
  COVCCoordenadas.svc/json/Consulta_RCCOOR?CoorX&CoorY&SRS   coordenadas -> RC de parcela
  COVCCoordenadas.svc/json/Consulta_CPMRC?Provincia&Municipio&SRS&RefCat   RC -> coordenadas
  COVCCallejero.svc/json/Consulta_DNPRC?Provincia&Municipio&RefCat         datos no protegidos
Respuesta de error verificada en vivo (2026-12-10):
  {"Consulta_RCCOORResult":{"control":{"cuerr":1},"lerr":[{"cod":"16","des":"PARA ESAS COORDENADAS NO HAY REFERENCIA DISPONIBLE"}]}}
La respuesta incluye Access-Control-Allow-Origin: * (el navegador del usuario puede
consultarla directamente: ver /api/catastro/relay).

Los servicios NO devuelven titulares, NIF ni domicilios (datos protegidos, art. 51 y 53 del
TRLCI). Este conector nunca intenta obtenerlos.
"""
from __future__ import annotations

import re
from typing import Any

from app.connectors.base import HttpSource, SourceBadResponse, SourceNoData
from app.core.config import get_settings

BASE = "https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero"
RC14_RE = re.compile(r"^[0-9A-Z]{14}$")
RC20_RE = re.compile(r"^[0-9A-Z]{20}$")


def normalize_rc(rc: str) -> str:
    return re.sub(r"[^0-9A-Za-z]", "", rc or "").upper()


def is_cadastral_ref(text: str) -> bool:
    t = normalize_rc(text)
    return bool(RC14_RE.match(t) or RC20_RE.match(t)) and any(c.isdigit() for c in t) and any(c.isalpha() for c in t)


def _as_list(v: Any) -> list:
    if v is None:
        return []
    return v if isinstance(v, list) else [v]


def _result(data: dict, key: str) -> dict:
    """Devuelve el nodo '<op>Result' sin depender de mayúsculas/minúsculas."""
    for k, v in data.items():
        if k.lower() == key.lower():
            return v or {}
    return data


def _errors(res: dict) -> list[dict]:
    return [e for e in _as_list(res.get("lerr")) if isinstance(e, dict)]


def _rc_from_parts(rc: dict) -> str:
    return "".join(str(rc.get(k, "")) for k in ("pc1", "pc2", "car", "cc1", "cc2")).strip()


def _fnum(v: Any) -> float | None:
    if v in (None, ""):
        return None
    try:
        return float(str(v).replace(".", "").replace(",", ".")) if "," in str(v) else float(v)
    except ValueError:
        return None


def parse_rccoor(data: dict) -> list[dict]:
    res = _result(data, "Consulta_RCCOORResult")
    errs = _errors(res)
    if errs and not res.get("coordenadas"):
        raise SourceNoData("catastro_ovc", "; ".join(f"{e.get('cod')}: {e.get('des')}" for e in errs))
    out = []
    for c in _as_list((res.get("coordenadas") or {}).get("coord")):
        pc = c.get("pc") or {}
        geo = c.get("geo") or {}
        out.append(
            {
                "cadastral_ref": f"{pc.get('pc1', '')}{pc.get('pc2', '')}",
                "address": c.get("ldt"),
                "lon": _fnum(geo.get("xcen")),
                "lat": _fnum(geo.get("ycen")),
            }
        )
    return out


def parse_cpmrc(data: dict) -> dict | None:
    res = _result(data, "Consulta_CPMRCResult")
    errs = _errors(res)
    coords = _as_list((res.get("coordenadas") or {}).get("coord"))
    if not coords:
        if errs:
            raise SourceNoData("catastro_ovc", "; ".join(f"{e.get('cod')}: {e.get('des')}" for e in errs))
        return None
    c = coords[0]
    geo = c.get("geo") or {}
    pc = c.get("pc") or {}
    return {
        "cadastral_ref": f"{pc.get('pc1', '')}{pc.get('pc2', '')}",
        "address": c.get("ldt"),
        "lon": _fnum(geo.get("xcen")),
        "lat": _fnum(geo.get("ycen")),
    }


def _parse_bi(bi: dict, lcons: list) -> dict:
    idbi = bi.get("idbi") or {}
    dt = bi.get("dt") or {}
    loine = dt.get("loine") or {}
    lourb = (((dt.get("locs") or {}).get("lous") or {}).get("lourb")) or {}
    loint = lourb.get("loint") or {}
    debi = bi.get("debi") or {}
    rc20 = _rc_from_parts(idbi.get("rc") or {})
    constructions = []
    for c in _as_list(lcons):
        li = (((c.get("dt") or {}).get("lourb") or {}).get("loint")) or {}
        constructions.append(
            {
                "use": c.get("lcd"),
                "area_m2": _fnum((c.get("dfcons") or {}).get("stl")),
                "stair": li.get("es"),
                "floor": li.get("pt"),
                "door": li.get("pu"),
            }
        )
    year = debi.get("ant")
    return {
        "cadastral_ref20": rc20,
        "cadastral_ref14": rc20[:14],
        "property_class": idbi.get("cn"),
        "province_ine": str(loine.get("cp", "")).zfill(2) if loine.get("cp") else None,
        "municipality_ine": str(loine.get("cm", "")).zfill(3) if loine.get("cm") else None,
        "cadastre_municipality_code": dt.get("cmc"),
        "province_name": dt.get("np"),
        "municipality_name": dt.get("nm"),
        "address": bi.get("ldt"),
        "postal_code": lourb.get("dp"),
        "stair": loint.get("es"),
        "floor": loint.get("pt"),
        "door": loint.get("pu"),
        "use": debi.get("luso"),
        "built_area_m2": _fnum(debi.get("sfc")),
        "participation_pct": _fnum(debi.get("cpt")),
        "year_built": int(year) if str(year or "").isdigit() else None,
        "constructions": constructions,
    }


def parse_dnprc(data: dict) -> dict:
    """Devuelve {'properties': [...], 'list_only': bool}.

    - Si la RC corresponde a un único inmueble: datos completos (uso, superficie, año…).
    - Si es una parcela con varios inmuebles: lista de RC20 con uso, superficie y año
      (bloque `debi`), sin el desglose de construcciones.
    """
    res = _result(data, "consulta_dnprcResult")
    errs = _errors(res)
    bico = res.get("bico")
    if bico:
        return {"properties": [_parse_bi(bico.get("bi") or {}, (bico.get("lcons") or []))], "list_only": False}
    items = []
    for r in _as_list((res.get("lrcdnp") or {}).get("rcdnp")):
        rc20 = _rc_from_parts(r.get("rc") or {})
        dt = r.get("dt") or {}
        lourb = (((dt.get("locs") or {}).get("lous") or {}).get("lourb")) or {}
        loint = lourb.get("loint") or {}
        dirr = lourb.get("dir") or {}
        addr = " ".join(str(x) for x in (dirr.get("tv"), dirr.get("nv"), dirr.get("pnp")) if x)
        debi = r.get("debi") or {}
        items.append(
            {
                "cadastral_ref20": rc20,
                "cadastral_ref14": rc20[:14],
                "address": addr or None,
                "postal_code": lourb.get("dp"),
                "municipality_name": dt.get("nm"),
                "province_name": dt.get("np"),
                "stair": loint.get("es"),
                "floor": loint.get("pt"),
                "door": loint.get("pu"),
                # La lista también publica datos económicos básicos de cada inmueble (debi).
                "use": debi.get("luso"),
                "built_area_m2": _fnum(debi.get("sfc")),
                "participation_pct": (_fnum(debi.get("cpt")) or None),
                "year_built": int(debi["ant"]) if str(debi.get("ant") or "").isdigit() else None,
            }
        )
    if not items and errs:
        raise SourceNoData("catastro_ovc", "; ".join(f"{e.get('cod')}: {e.get('des')}" for e in errs))
    return {"properties": items, "list_only": True}


class CatastroOVC(HttpSource):
    key = "catastro_ovc"

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.min_interval_s = get_settings().catastro_min_interval_s

    def _json(self, url: str, params: dict, op: str) -> dict:
        r = self.request(url, params, op, headers={"Accept": "application/json"})
        try:
            return r.json()
        except ValueError as e:
            raise SourceBadResponse(self.key, f"Respuesta no JSON en {op}") from e

    def rc_at(self, lon: float, lat: float) -> list[dict]:
        data = self._json(
            f"{BASE}/COVCCoordenadas.svc/json/Consulta_RCCOOR",
            {"CoorX": f"{lon:.7f}", "CoorY": f"{lat:.7f}", "SRS": "EPSG:4326"},
            "Consulta_RCCOOR",
        )
        return parse_rccoor(data)

    def coords_of(self, rc: str) -> dict | None:
        data = self._json(
            f"{BASE}/COVCCoordenadas.svc/json/Consulta_CPMRC",
            {"Provincia": "", "Municipio": "", "SRS": "EPSG:4326", "RefCat": normalize_rc(rc)[:14]},
            "Consulta_CPMRC",
        )
        return parse_cpmrc(data)

    def dnprc(self, rc: str) -> dict:
        data = self._json(
            f"{BASE}/COVCCallejero.svc/json/Consulta_DNPRC",
            {"Provincia": "", "Municipio": "", "RefCat": normalize_rc(rc)},
            "Consulta_DNPRC",
        )
        return parse_dnprc(data)
