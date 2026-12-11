"""Gestión territorial: importación de municipios (IGN) y centros urbanos (CartoCiudad)."""
from __future__ import annotations

import json
import logging

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext, SourceError
from app.connectors.cartociudad import CartoCiudad
from app.connectors.ign import IGNAdministrativeUnits, MunicipalityBoundary
from app.core.territory_codes import CCAA, INITIAL_ACTIVE_MUNICIPALITIES, PROVINCES, cadastre_regime, ign_national_code
from app.models import Municipality

log = logging.getLogger(__name__)


def upsert_boundary(db: Session, b: MunicipalityBoundary) -> Municipality:
    m = db.scalar(select(Municipality).where(Municipality.ine_code == b.ine_code))
    prov_name, ccaa_code = PROVINCES.get(b.province_code, (None, b.ccaa_code))
    if m is None:
        m = Municipality(ine_code=b.ine_code, name=b.name, province_code=b.province_code)
        db.add(m)
    m.national_code = b.national_code
    m.name = b.name
    m.province_code = b.province_code
    m.province_name = prov_name
    m.ccaa_code = ccaa_code
    m.ccaa_name = CCAA.get(ccaa_code)
    m.cadastre_regime = cadastre_regime(b.province_code)
    if m.cadastre_regime != "comun" and m.coverage_status in (None, "available"):
        # Catastros forales (Navarra, Álava, Bizkaia, Gipuzkoa): conector pendiente de implementar.
        m.coverage_status = "foral_pendiente"
    m.boundary_source = "IGN WFS INSPIRE Unidades Administrativas"
    db.flush()
    if b.geometry:
        db.execute(
            text(
                """UPDATE municipalities SET
                     geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(:g),4326)),3)),
                     geom_simplified = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SimplifyPreserveTopology(ST_SetSRID(ST_GeomFromGeoJSON(:g),4326), 0.001)),3))
                   WHERE id = :id"""
            ),
            {"g": json.dumps(b.geometry), "id": m.id},
        )
        db.execute(
            text("UPDATE municipalities SET center = ST_PointOnSurface(geom), center_source = 'punto_interior_termino' WHERE id = :id AND center IS NULL"),
            {"id": m.id},
        )
    return m


def import_province(db: Session, province_code: str, ctx: QueryContext | None = None) -> int:
    ign = IGNAdministrativeUnits(ctx)
    try:
        items = ign.municipalities_of_province(province_code)
    finally:
        ign.close()
    for b in items:
        upsert_boundary(db, b)
    db.commit()
    return len(items)


def import_all(db: Session, ctx: QueryContext | None = None, provinces: list[str] | None = None) -> dict:
    result = {}
    for p in provinces or sorted(PROVINCES):
        try:
            result[p] = import_province(db, p, ctx)
        except SourceError as e:
            db.rollback()
            result[p] = f"error: {e}"
            log.warning("Importación provincia %s fallida: %s", p, e)
    return result


def set_urban_center(db: Session, m: Municipality, ctx: QueryContext | None = None) -> bool:
    """Centro urbano = punto del núcleo de población principal según CartoCiudad (tipo
    'poblacion' con el mismo nombre y código INE). Si no se obtiene, se mantiene el punto
    interior del término municipal."""
    cc = CartoCiudad(ctx)
    try:
        cands = cc.candidates(m.name, limit=10)
        pick = next((c for c in cands if c["type"] == "poblacion" and c["ine_code"] == m.ine_code and (c["label"] or "").split(",")[0].strip().lower() == m.name.lower()), None)
        if not pick:
            return False
        full = cc.find(pick["id"], "poblacion")
    except SourceError:
        return False
    finally:
        cc.close()
    if not full:
        return False
    wkt = full.get("geom_wkt")
    if wkt:
        db.execute(
            text("""UPDATE municipalities SET center = (SELECT CASE WHEN ST_Contains(g, ST_Centroid(g)) THEN ST_Centroid(g) ELSE ST_PointOnSurface(g) END
                     FROM (SELECT ST_SetSRID(ST_GeomFromText(:w),4326) AS g) s),
                     center_source='cartociudad_poblacion' WHERE id=:id"""),
            {"w": wkt, "id": m.id},
        )
    elif full.get("lat") and full.get("lng"):
        db.execute(
            text("UPDATE municipalities SET center = ST_SetSRID(ST_MakePoint(:x,:y),4326), center_source='cartociudad_poblacion' WHERE id=:id"),
            {"x": full["lng"], "y": full["lat"], "id": m.id},
        )
    else:
        return False
    db.commit()
    return True


def ensure_initial_zones(db: Session, ctx: QueryContext | None = None) -> list[str]:
    """Garantiza León capital y Lugo capital (municipios, no provincias) activos."""
    done = []
    for ine, name in INITIAL_ACTIVE_MUNICIPALITIES.items():
        m = db.scalar(select(Municipality).where(Municipality.ine_code == ine))
        if m is None or m.geom is None:
            ign = IGNAdministrativeUnits(ctx)
            try:
                b = ign.municipality(ign_national_code(ine))
            finally:
                ign.close()
            if b is None:
                continue
            m = upsert_boundary(db, b)
            db.commit()
        if not m.research_active:
            m.research_active = True
            m.coverage_status = "pending" if m.coverage_status == "available" else m.coverage_status
            m.priority = max(m.priority, 100)
        db.commit()
        # Un centro fijado a mano (p. ej. el casco histórico) no se sustituye.
        if m.center_source not in ("cartociudad_poblacion", "manual"):
            set_urban_center(db, m, ctx)
        done.append(f"{name} ({ine})")
    return done


def coverage_breakdown(db: Session) -> dict:
    rows = db.execute(
        select(Municipality.ccaa_code, Municipality.ccaa_name, Municipality.coverage_status, func.count()).group_by(
            Municipality.ccaa_code, Municipality.ccaa_name, Municipality.coverage_status
        )
    ).all()
    out: dict[str, dict] = {}
    for code, name, status, n in rows:
        d = out.setdefault(code or "?", {"ccaa_code": code, "ccaa_name": name, "total": 0})
        d[status] = n
        d["total"] += n
    return {"by_ccaa": sorted(out.values(), key=lambda x: x["ccaa_code"] or "")}
