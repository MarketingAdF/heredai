"""CartoCiudad (IGN/CNIG) – geocodificador oficial de direcciones postales.

Endpoints probados en vivo:
  /geocoder/api/geocoder/candidates?q=...&limit=n  -> candidatos (portal, calle, municipio…)
  /geocoder/api/geocoder/reverseGeocode?lon=..&lat=..  -> portal más cercano
Los resultados de tipo "portal" incluyen `refCatastral` (RC de 14 posiciones de la parcela
asociada al portal). OJO: la geocodificación inversa devuelve el portal MÁS CERCANO, que no
tiene por qué estar en la parcela pulsada: se marca como tal y se valida con el Catastro.
Licencia: CC BY 4.0 – "CartoCiudad © IGN".
"""
from __future__ import annotations

from app.connectors.base import HttpSource, SourceBadResponse
from app.core.config import get_settings
from app.connectors.catastro_ovc import is_cadastral_ref

BASE = "https://www.cartociudad.es/geocoder/api/geocoder"


def _normalize(c: dict) -> dict:
    rc = (c.get("refCatastral") or None) if c.get("type") == "portal" else None
    lat, lng = c.get("lat"), c.get("lng")
    if (lat in (0, 0.0, None)) and c.get("geom") and str(c["geom"]).startswith("POINT("):
        try:
            x, y = str(c["geom"])[6:-1].split()
            lng, lat = float(x), float(y)
        except ValueError:
            pass
    return {
        "id": c.get("id"),
        "type": c.get("type"),
        "label": c.get("address"),
        "street_type": c.get("tip_via"),
        "portal": c.get("portalNumber"),
        "municipality": c.get("muni"),
        "ine_code": c.get("muniCode"),
        "province": c.get("province"),
        "postal_code": c.get("postalCode"),
        # Solo referencias del Catastro común (14/20 caracteres). Las de catastros forales
        # (p. ej. Álava) tienen otro formato y se conservan aparte.
        "cadastral_ref": rc if rc and is_cadastral_ref(rc) else None,
        "foral_ref": rc if rc and not is_cadastral_ref(rc) else None,
        "lat": lat if lat else None,
        "lng": lng if lng else None,
        "source": "cartociudad",
    }


class CartoCiudad(HttpSource):
    key = "cartociudad"

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.min_interval_s = get_settings().cartociudad_min_interval_s

    def candidates(self, q: str, limit: int = 8) -> list[dict]:
        r = self.request(f"{BASE}/candidates", {"q": q, "limit": limit}, "candidates")
        try:
            data = r.json()
        except ValueError as e:
            raise SourceBadResponse(self.key, "Respuesta no JSON") from e
        return [_normalize(c) for c in data if isinstance(c, dict)]

    def find(self, cid: str, ctype: str) -> dict | None:
        r = self.request(f"{BASE}/find", {"id": cid, "type": ctype}, "find")
        try:
            data = r.json()
        except ValueError:
            return None
        return _normalize(data) | {"geom_wkt": data.get("geom")} if isinstance(data, dict) else None

    def reverse(self, lon: float, lat: float) -> dict | None:
        r = self.request(f"{BASE}/reverseGeocode", {"lon": lon, "lat": lat}, "reverseGeocode")
        if not r.content.strip():
            return None
        try:
            data = r.json()
        except ValueError:
            return None
        return _normalize(data) if isinstance(data, dict) and data.get("type") else None
