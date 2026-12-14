"""Entorno comercial de una vivienda: tipo de calle y comercios cercanos, con datos de OpenStreetMap.

- Calle de la vivienda: se busca la calle de su dirección catastral entre las cercanas (por nombre, nunca
  se adivina); si no aparece, la más próxima. Su categoría en OSM indica el paso de gente y coches:
  avenida o calle principal, calle de tránsito, peatonal, calle de barrio o callejón / vía de servicio.
- Comercios y servicios a menos de 100 m (tiendas, bares, farmacias, bancos…).
- Esquina: dos calles con nombre distinto a menos de 12 m.
El resultado se guarda en `parcels.raw["entorno"]` con su fecha y alimenta el índice comercial.
"""
from __future__ import annotations

import difflib
import math
import re
from datetime import datetime, timezone
from typing import Any

from geoalchemy2.shape import to_shape
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext
from app.connectors.mivau import norm_name
from app.connectors.openfreemap import OpenFreeMap
from app.models import Parcel

ATTRIBUTION = "© colaboradores de OpenStreetMap (ODbL), vía OpenFreeMap"
COMERCIO = {
    "shop", "grocery", "clothing_store", "bakery", "butcher", "jewelry", "hairdresser", "alcohol_shop", "beer", "bar",
    "restaurant", "cafe", "fast_food", "ice_cream", "pharmacy", "bank", "atm", "laundry", "mobile_phone", "optician",
    "books", "music", "florist", "furniture", "shoes", "gift", "toys", "bicycle", "veterinary", "post", "cinema",
    "theatre", "lodging", "cosmetics", "deli", "greengrocer", "confectionery", "convenience", "supermarket", "pub",
}
# Tipos de vía del Catastro que indican calle estrecha o sin paso.
VIA_ESTRECHA = {"CJ", "PJ", "RC", "CZ", "CA", "PA", "CX"}
NOMBRE_ESTRECHO = re.compile(r"^(callej|calexa|calella|pasaje|pasaxe|pasadizo|recanto|carril|adarve)", re.I)
VIA_PRINCIPAL = {"AV", "GV", "PS", "RD", "CR", "AU", "BV"}
PALABRAS_TIPO = {
    "calle", "rua", "avenida", "av", "plaza", "praza", "ronda", "paseo", "travesia", "callejon", "pasaje", "pasaxe",
    "recanto", "carril", "camino", "camino", "gran", "via", "carretera", "calexa", "glorieta", "costanilla", "cuesta",
    "de", "do", "da", "dos", "das", "del", "la", "el", "los", "las", "y", "e", "o", "a",
}

NIVELES = {
    "principal": "Avenida o calle principal: mucho paso de coches y peatones",
    "transitada": "Calle de tránsito: paso frecuente",
    "peatonal_comercial": "Calle peatonal con mucho comercio",
    "peatonal": "Calle peatonal tranquila",
    "barrio": "Calle de barrio: poco paso",
    "callejon": "Callejón, pasaje o vía de servicio: casi sin paso",
}


def _tokens(s: str) -> str:
    return " ".join(t for t in norm_name(s).replace("-", " ").split() if t not in PALABRAS_TIPO)


def parse_address(addr: str | None) -> tuple[str | None, str | None]:
    """«RU NOVA 54 27001 LUGO (LUGO)» → ("RU", "nova"); «RD MURALLA (DA) 105» → ("RD", "muralla")."""
    if not addr:
        return None, None
    m = re.match(r"^\s*([A-Z]{2})\s+(.+?)(?:\s+\(([^)]*)\))?\s+(?:\d|S/N|KM|BL|$)", addr.strip().upper())
    if not m:
        return None, _tokens(addr) or None
    return m.group(1), _tokens(m.group(2)) or None


def _dist_seg(p, a, b) -> float:
    (px, py), (ax, ay), (bx, by) = p, a, b
    dx, dy = bx - ax, by - ay
    t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def _dist(p, parts) -> float:
    best = 1e12
    for part in parts:
        if len(part) == 1:
            best = min(best, math.hypot(p[0] - part[0][0], p[1] - part[0][1]))
        for a, b in zip(part, part[1:]):
            best = min(best, _dist_seg(p, a, b))
    return best


def _same_street(cat: str, osm: str) -> bool:
    if not cat or not osm:
        return False
    if cat == osm or set(cat.split()) <= set(osm.split()) or set(osm.split()) <= set(cat.split()):
        return True
    return difflib.SequenceMatcher(None, cat, osm).ratio() >= 0.82


def analyse(lon: float, lat: float, address: str | None, ctx: QueryContext | None = None) -> dict[str, Any]:
    src = OpenFreeMap(ctx)
    try:
        d, p, mpu = src.around(lon, lat, {"transportation_name", "transportation", "poi"})
    finally:
        src.close()
    tipo_via, nombre_cat = parse_address(address)

    calles = []
    for f in (d.get("transportation_name") or {}).get("features", []):
        pr = f["props"]
        if pr.get("class") in ("rail", "transit", "ferry", "aerialway", "raceway") or not pr.get("name"):
            continue
        dist = _dist(p, f["parts"]) * mpu
        if dist <= 60:
            calles.append({"nombre": pr.get("name"), "clase": pr.get("class"), "subclase": pr.get("subclass"), "m": round(dist)})
    calles.sort(key=lambda c: c["m"])

    propia = next((c for c in calles if _same_street(nombre_cat or "", _tokens(c["nombre"]))), None)
    coincide = propia is not None
    if propia is None:
        propia = next((c for c in calles if c["m"] <= 25), None)

    comercios = 0
    for f in (d.get("poi") or {}).get("features", []):
        pr = f["props"]
        if (pr.get("class") in COMERCIO or pr.get("subclass") in COMERCIO) and _dist(p, f["parts"]) * mpu <= 100:
            comercios += 1

    nombres_cerca = {_tokens(c["nombre"]) for c in calles if c["m"] <= 14 and not (c["clase"] == "path" and c["subclase"] not in ("pedestrian",))}
    esquina = len(nombres_cerca) >= 2

    nivel = None
    if propia:
        clase, sub = propia["clase"], propia["subclase"]
        estrecha = (tipo_via in VIA_ESTRECHA) or bool(NOMBRE_ESTRECHO.match(norm_name(propia["nombre"])))
        if clase in ("service", "track") or (clase == "path" and sub not in ("pedestrian", "living_street")) or estrecha:
            nivel = "callejon"
        elif clase in ("motorway", "trunk", "primary", "secondary"):
            nivel = "principal"
        elif clase == "tertiary" or (tipo_via in VIA_PRINCIPAL and clase == "minor"):
            nivel = "transitada"
        elif (clase == "path" and sub == "pedestrian") or sub == "living_street":
            nivel = "peatonal_comercial" if comercios >= 10 else "peatonal"
        else:
            nivel = "barrio"
    return {
        "nivel": nivel,
        "descripcion": NIVELES.get(nivel or "", "No se ha podido identificar la calle en OpenStreetMap"),
        "calle": propia["nombre"] if propia else None,
        "clase_osm": f"{propia['clase']}/{propia['subclase']}" if propia and propia["subclase"] else (propia["clase"] if propia else None),
        "coincide_con_direccion": coincide,
        "tipo_via_catastro": tipo_via,
        "comercios_100m": comercios,
        "esquina": esquina,
        "calles_cercanas": calles[:5],
        "fuente": ATTRIBUTION,
        "fecha": datetime.now(timezone.utc).date().isoformat(),
    }


def refresh_parcel_environment(db: Session, p: Parcel, ctx: QueryContext | None = None) -> dict[str, Any] | None:
    if p.centroid is None:
        return None
    c = to_shape(p.centroid)
    env = analyse(c.x, c.y, p.address, ctx)
    p.raw = {**(p.raw or {}), "entorno": env}  # nuevo dict para que SQLAlchemy detecte el cambio
    return env
