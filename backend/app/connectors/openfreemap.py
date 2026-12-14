"""OpenFreeMap – teselas vectoriales de OpenStreetMap (esquema OpenMapTiles). Gratis, sin clave ni límite
de uso declarado; las mismas teselas que ya pinta el mapa de Heredai.

Se usan para saber, alrededor de una vivienda, qué tipo de calle es (avenida, calle de barrio, peatonal,
callejón o vía de servicio) y cuántos comercios y servicios hay cerca. Datos © colaboradores de
OpenStreetMap (ODbL). Una tesela de nivel 14 cubre ~1,8 km × 1,8 km: se guarda en disco 30 días y se
reutiliza para todas las viviendas de esa zona.
"""
from __future__ import annotations

import hashlib
import math
import os
import tempfile
import time
from typing import Any

from app.connectors.base import HttpSource

TILEJSON = "https://tiles.openfreemap.org/planet"
Z = 14
CACHE_DIR = os.path.join(tempfile.gettempdir(), "heredai_ofm")
TTL_S = 30 * 24 * 3600


# ---------------- Decodificador mínimo de Mapbox Vector Tile (protobuf) ----------------

def _varint(b: bytes, i: int) -> tuple[int, int]:
    r = s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 0x7F) << s
        if c < 0x80:
            return r, i
        s += 7


def _fields(b: bytes):
    i, n = 0, len(b)
    while i < n:
        key, i = _varint(b, i)
        f, wt = key >> 3, key & 7
        if wt == 0:
            v, i = _varint(b, i)
        elif wt == 2:
            ln, i = _varint(b, i)
            v, i = b[i:i + ln], i + ln
        elif wt == 1:
            v, i = b[i:i + 8], i + 8
        elif wt == 5:
            v, i = b[i:i + 4], i + 4
        else:
            raise ValueError("Tesela no válida")
        yield f, wt, v


def _packed(b: bytes) -> list[int]:
    out, i = [], 0
    while i < len(b):
        v, i = _varint(b, i)
        out.append(v)
    return out


def _value(b: bytes) -> Any:
    import struct

    for f, _wt, v in _fields(b):
        if f == 1:
            return v.decode("utf-8", "replace")
        if f == 2:
            return struct.unpack("<f", v)[0]
        if f == 3:
            return struct.unpack("<d", v)[0]
        if f in (4, 5):
            return v
        if f == 6:
            return (v >> 1) ^ -(v & 1)
        if f == 7:
            return bool(v)
    return None


def _geometry(cmds: list[int]) -> list[list[tuple[int, int]]]:
    """Devuelve una lista de trazos (cada uno, lista de puntos en coordenadas de la tesela, y hacia abajo)."""
    parts: list[list[tuple[int, int]]] = []
    x = y = 0
    i = 0
    cur: list[tuple[int, int]] = []
    while i < len(cmds):
        cmd, count = cmds[i] & 7, cmds[i] >> 3
        i += 1
        if cmd == 7:  # ClosePath
            if cur:
                cur.append(cur[0])
            continue
        for _ in range(count):
            dx, dy = cmds[i], cmds[i + 1]
            i += 2
            x += (dx >> 1) ^ -(dx & 1)
            y += (dy >> 1) ^ -(dy & 1)
            if cmd == 1:  # MoveTo
                if cur:
                    parts.append(cur)
                cur = [(x, y)]
            else:
                cur.append((x, y))
    if cur:
        parts.append(cur)
    return parts


def decode(data: bytes, layers: set[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for f, _wt, lb in _fields(data):
        if f != 3:
            continue
        name, extent, keys, vals, feats = "", 4096, [], [], []
        for lf, _lwt, lv in _fields(lb):
            if lf == 1:
                name = lv.decode()
            elif lf == 2:
                feats.append(lv)
            elif lf == 3:
                keys.append(lv.decode())
            elif lf == 4:
                vals.append(_value(lv))
            elif lf == 5:
                extent = lv
        if name not in layers:
            continue
        features = []
        for fb in feats:
            tags, gtype, geom = [], 0, []
            for ff, _fwt, fv in _fields(fb):
                if ff == 2:
                    tags = _packed(fv)
                elif ff == 3:
                    gtype = fv
                elif ff == 4:
                    geom = _packed(fv)
            props = {keys[tags[k]]: vals[tags[k + 1]] for k in range(0, len(tags) - 1, 2)}
            features.append({"type": gtype, "props": props, "parts": _geometry(geom)})
        out[name] = {"extent": extent, "features": features}
    return out


# ---------------- Conector ----------------

def tile_xy(lon: float, lat: float, z: int = Z) -> tuple[float, float]:
    n = 2 ** z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


class OpenFreeMap(HttpSource):
    key = "openfreemap"
    min_interval_s = 0.3
    _tiles_url: str | None = None
    _tiles_at: float = 0

    def _template(self) -> str:
        if not OpenFreeMap._tiles_url or time.time() - OpenFreeMap._tiles_at > 6 * 3600:
            tj = self.request(TILEJSON, None, "tilejson").json()
            OpenFreeMap._tiles_url, OpenFreeMap._tiles_at = tj["tiles"][0], time.time()
        return OpenFreeMap._tiles_url  # type: ignore[return-value]

    def tile(self, x: int, y: int, z: int = Z) -> bytes:
        os.makedirs(CACHE_DIR, exist_ok=True)
        path = os.path.join(CACHE_DIR, hashlib.sha1(f"{z}/{x}/{y}".encode()).hexdigest() + ".pbf")
        if os.path.exists(path) and time.time() - os.path.getmtime(path) < TTL_S:
            with open(path, "rb") as fh:
                return fh.read()
        url = self._template().replace("{z}", str(z)).replace("{x}", str(x)).replace("{y}", str(y))
        data = self.request(url, None, "tesela").content
        tmp = path + ".tmp"
        with open(tmp, "wb") as fh:
            fh.write(data)
        os.replace(tmp, path)
        return data

    def around(self, lon: float, lat: float, layers: set[str]) -> tuple[dict[str, dict], tuple[float, float], float]:
        """Capas de la tesela que contiene el punto, la posición del punto en esa tesela y metros por unidad."""
        fx, fy = tile_xy(lon, lat)
        tx, ty = int(fx), int(fy)
        d = decode(self.tile(tx, ty), layers)
        extent = next((v["extent"] for v in d.values()), 4096)
        m_per_unit = 40075016.686 * math.cos(math.radians(lat)) / (2 ** Z) / extent
        return d, ((fx - tx) * extent, (fy - ty) * extent), m_per_unit
