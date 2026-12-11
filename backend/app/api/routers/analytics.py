"""Analítica territorial: cifras por ciudad y rejilla para el mapa de calor 3D.

Todo se calcula en el momento a partir de la base de datos (parcelas analizadas, viviendas con
indicios de desuso y expedientes). No hay datos de ejemplo: si una ciudad aún no se ha rastreado,
sus cifras salen a cero.
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.db import get_db
from app.models import User

router = APIRouter(prefix="/api", tags=["analitica"])

UMBRAL = 35  # mismo umbral que la creación automática de expedientes


@router.get("/analytics/cities")
def cities(db: Session = Depends(get_db), _: User = Depends(current_user)):
    rows = db.execute(
        text(
            """
            SELECT m.ine_code, m.name, m.province_name, ST_X(m.center), ST_Y(m.center),
                   COUNT(p.id) AS parcelas,
                   COUNT(p.id) FILTER (WHERE p.is_residential) AS residenciales,
                   COUNT(p.id) FILTER (WHERE p.abandonment_score >= :u) AS con_indicios,
                   COUNT(p.id) FILTER (WHERE p.abandonment_level = 'indicios_altos') AS altos,
                   COUNT(p.id) FILTER (WHERE p.abandonment_level = 'indicios_medios') AS medios,
                   COUNT(p.id) FILTER (WHERE p.abandonment_level = 'indicios_bajos') AS bajos,
                   COUNT(p.id) FILTER (WHERE p.abandonment_score >= :u AND p.worst_condition = 'ruin') AS ruina,
                   COUNT(p.id) FILTER (WHERE p.abandonment_score >= :u AND p.worst_condition = 'declined') AS deficiente,
                   ROUND(AVG(p.year_built) FILTER (WHERE p.abandonment_score >= :u AND p.year_built > 1500)) AS anio_medio,
                   MIN(p.year_built) FILTER (WHERE p.abandonment_score >= :u AND p.year_built > 1500) AS anio_min,
                   (SELECT COUNT(*) FROM cases c WHERE c.municipality_id = m.id AND c.deleted_at IS NULL) AS expedientes,
                   (SELECT COUNT(*) FROM exploration_cells e WHERE e.municipality_id = m.id AND e.status = 'done') AS celdas_hechas,
                   (SELECT COUNT(*) FROM exploration_cells e WHERE e.municipality_id = m.id) AS celdas
            FROM municipalities m
            LEFT JOIN parcels p ON p.municipality_id = m.id
            WHERE m.research_active
            GROUP BY m.id
            ORDER BY m.name
            """
        ),
        {"u": UMBRAL},
    ).all()
    out = []
    for r in rows:
        out.append(
            {
                "ine": r[0], "name": r[1], "province": r[2], "center": [r[3], r[4]] if r[3] is not None else None,
                "parcelas": r[5], "residenciales": r[6], "con_indicios": r[7],
                "niveles": {"indicios_altos": r[8], "indicios_medios": r[9], "indicios_bajos": r[10]},
                "ruina": r[11], "deficiente": r[12],
                "anio_medio": int(r[13]) if r[13] is not None else None, "anio_min": r[14],
                "expedientes": r[15], "celdas_hechas": r[16], "celdas": r[17],
                "tasa_indicios": round(100 * r[7] / r[6], 1) if r[6] else None,
            }
        )
    return {"umbral": UMBRAL, "ciudades": out}


@router.get("/analytics/grid.geojson")
def grid(
    ine: str | None = None,
    size: int = Query(150, ge=50, le=1000, description="Lado de la celda en metros"),
    db: Session = Depends(get_db),
    _: User = Depends(current_user),
):
    """Rejilla de celdas cuadradas (ETRS89 / UTM 30N) con viviendas analizadas y con indicios."""
    where = "m.research_active" if not ine else "m.ine_code = :ine"
    rows = db.execute(
        text(
            f"""
            WITH pts AS (
              SELECT ST_SnapToGrid(ST_Transform(p.centroid, 25830), :s) AS g, p.abandonment_score AS sc
              FROM parcels p JOIN municipalities m ON m.id = p.municipality_id
              WHERE {where} AND p.is_residential AND p.centroid IS NOT NULL
            )
            SELECT ST_AsGeoJSON(ST_Transform(ST_MakeEnvelope(ST_X(g) - :h, ST_Y(g) - :h, ST_X(g) + :h, ST_Y(g) + :h, 25830), 4326), 6),
                   COUNT(*) AS viviendas,
                   COUNT(*) FILTER (WHERE sc >= :u) AS con_indicios,
                   ROUND(AVG(sc)::numeric, 1) AS media
            FROM pts GROUP BY g
            """
        ),
        {"s": size, "h": size / 2, "u": UMBRAL, "ine": ine},
    ).all()
    if ine and not rows:
        exists = db.execute(text("SELECT 1 FROM municipalities WHERE ine_code = :i"), {"i": ine}).first()
        if not exists:
            raise HTTPException(404, "Municipio no cargado")
    import json

    feats = [
        {"type": "Feature", "geometry": json.loads(r[0]), "properties": {"viviendas": r[1], "con_indicios": r[2], "media": float(r[3] or 0)}}
        for r in rows
    ]
    return {"type": "FeatureCollection", "features": feats, "size_m": size}
