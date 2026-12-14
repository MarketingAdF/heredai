"""Capas propias del mapa: teselas vectoriales (MVT) generadas por PostGIS y GeoJSON de expedientes.

Las capas base (OSM, IGN, PNOA, Catastro WMS) se cargan directamente en el navegador desde
los servidores oficiales; aquí solo se sirven los datos de la plataforma.
"""
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.db import get_db
from app.models import User
from app.services.scoring import is_top

router = APIRouter(prefix="/api", tags=["mapa"])

LAYERS = {
    # Vista de España (z < 9): solo los municipios activos, con su contorno simplificado. Los 8.132
    # municipios solo se cargan con zoom de comarca (z >= 9), cuando ya caben pocos en pantalla.
    "municipalities": """
        WITH b AS (SELECT ST_TileEnvelope(:z,:x,:y) AS g, ST_Transform(ST_TileEnvelope(:z,:x,:y),4326) AS g4),
             n AS (SELECT municipality_id, count(*) AS cases FROM cases WHERE deleted_at IS NULL GROUP BY municipality_id)
        SELECT ST_AsMVT(t, 'municipalities', 4096, 'geom') FROM (
          SELECT ST_AsMVTGeom(ST_Transform(CASE WHEN :z < 11 THEN COALESCE(m.geom_simplified, m.geom) ELSE m.geom END, 3857), b.g, 4096, 64, true) AS geom,
                 m.ine_code, m.name, m.province_name, m.coverage_status, m.research_active, COALESCE(n.cases, 0) AS cases
          FROM municipalities m CROSS JOIN b LEFT JOIN n ON n.municipality_id = m.id
          WHERE m.geom && b.g4 AND (:z >= 9 OR m.research_active)
        ) t""",
    "cells": """
        WITH b AS (SELECT ST_TileEnvelope(:z,:x,:y) AS g, ST_Transform(ST_TileEnvelope(:z,:x,:y),4326) AS g4)
        SELECT ST_AsMVT(t, 'cells', 4096, 'geom') FROM (
          SELECT ST_AsMVTGeom(ST_Transform(c.geom, 3857), b.g, 4096, 16, true) AS geom,
                 c.id::text AS id, c.ring, c.sector, c.order_index, c.status, c.parcels_found, c.candidates,
                 COALESCE(c.priority_override, 0) AS priority
          FROM exploration_cells c, b WHERE c.geom && b.g4 AND :z >= 10
        ) t""",
    "parcels": """
        WITH b AS (SELECT ST_TileEnvelope(:z,:x,:y) AS g, ST_Transform(ST_TileEnvelope(:z,:x,:y),4326) AS g4)
        SELECT ST_AsMVT(t, 'parcels', 4096, 'geom') FROM (
          SELECT ST_AsMVTGeom(ST_Transform(CASE WHEN :z >= 15 AND p.geom IS NOT NULL THEN p.geom ELSE p.centroid END, 3857), b.g, 4096, 16, true) AS geom,
                 p.id::text AS id, p.cadastral_ref AS rc, p.process_status AS status, COALESCE(p.abandonment_level,'') AS level,
                 COALESCE(p.abandonment_score, -1) AS score, COALESCE(p.is_residential, false) AS residential,
                 (c.id IS NOT NULL) AS has_case
          FROM parcels p LEFT JOIN cases c ON c.parcel_id = p.id AND c.deleted_at IS NULL, b
          WHERE COALESCE(p.geom, p.centroid) && b.g4 AND :z >= 12
        ) t""",
}


@router.get("/tiles/{layer}/{z}/{x}/{y}.pbf")
def tile(layer: str, z: int, x: int, y: int, db: Session = Depends(get_db), _: User = Depends(current_user)):
    sql = LAYERS.get(layer)
    if sql is None or not (0 <= z <= 22):
        raise HTTPException(404)
    data = db.execute(text(sql), {"z": z, "x": x, "y": y}).scalar()
    age = 300 if layer == "municipalities" else 30
    return Response(content=bytes(data or b""), media_type="application/vnd.mapbox-vector-tile", headers={"Cache-Control": f"private, max-age={age}"})


@router.get("/map/cases.geojson")
def cases_geojson(db: Session = Depends(get_db), _: User = Depends(current_user)):
    rows = db.execute(
        text(
            """SELECT c.id::text, c.code, c.title, s.key, s.label, s.color, c.owner_status, c.succession_status,
                      COALESCE(c.abandonment_score, 0), COALESCE(c.abandonment_level, ''), COALESCE(c.commercial_score, 0),
                      COALESCE(c.legal_complexity_score, 0), c.contact_status,
                      EXISTS(SELECT 1 FROM ownerships o WHERE o.parcel_id = c.parcel_id AND o.verification_status = 'verificado_documental') AS verified_owner,
                      ST_X(p.centroid), ST_Y(p.centroid),
                      (NULLIF(TRIM(c.contact_person), '') IS NOT NULL OR NULLIF(TRIM(c.contact_channel), '') IS NOT NULL
                       OR EXISTS(SELECT 1 FROM contact_leads l WHERE l.case_id = c.id AND l.validation_status = 'identidad_confirmada')) AS contact_known  -- = case_service.contact_known_clause
               FROM cases c JOIN pipeline_stages s ON s.id = c.stage_id JOIN parcels p ON p.id = c.parcel_id
               WHERE c.deleted_at IS NULL AND p.centroid IS NOT NULL"""
        )
    ).all()
    contacted = {"primer_contacto", "en_conversacion", "interesado_vender", "visita_pendiente", "oferta_realizada", "negociacion", "comprado"}
    feats = []
    for r in rows:
        feats.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [r[14], r[15]]},
                "properties": {
                    "id": r[0], "code": r[1], "title": r[2], "stage": r[3], "stage_label": r[4], "color": r[5],
                    "owner_status": r[6], "succession_status": r[7], "abandonment": r[8], "abandonment_level": r[9],
                    "commercial": r[10], "legal": r[11], "verified_owner": r[13],
                    "succession": r[6] in ("titular_fallecido_acreditado", "posible_sucesion", "herencia_en_tramitacion", "indicios_fallecimiento_pendientes") or r[7] in ("comunidad_hereditaria", "en_tramitacion", "yacente"),
                    "contacted": r[3] in contacted,
                    "contact_known": bool(r[16]),
                    "top": is_top(r[10]),
                    "opportunity": r[10] >= 50 or r[3] in ("interesado_vender", "visita_pendiente", "oferta_realizada", "negociacion"),
                },
            }
        )
    return {"type": "FeatureCollection", "features": feats}
