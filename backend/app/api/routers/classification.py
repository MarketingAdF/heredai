"""Clasificación de viviendas analizadas y cola de notas simples.

Ordena todas las viviendas procesadas por su índice de indicios de desuso y las separa en clases.
Las construcciones que el Catastro registra en ruina o demolidas se apartan: el objetivo son
viviendas en desuso que siguen en pie.

Enviar una vivienda a «nota simple» NO solicita nada al Registro: crea (o actualiza) el expediente
y prepara la tarea legal para que una persona la tramite en la sede de los Registradores. El
importe se controla con el presupuesto «consultas_registrales» y se anota como gasto cuando la
tarea se completa.
"""
from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.api.deps import current_user, require
from app.core.db import get_db
from app.models import Case, LegalTask, Parcel, PipelineStage, User
from app.services import audit, costs, crawler
from app.services.case_service import recompute_case_scores
from app.services.legal import LEGAL_TASK_TEMPLATES

router = APIRouter(prefix="/api", tags=["clasificación"])

IVA = 0.21
BUDGET_CATEGORY = "consultas_registrales"
TIERS = ("prioritaria", "revisar", "sin_indicios", "ruina", "pendiente")


def nota_simple_estimate() -> float:
    """Coste orientativo por finca, IVA incluido (arancel de la plantilla de tarea)."""
    return round(float(LEGAL_TASK_TEMPLATES["nota_simple"]["cost_estimate_eur"]) * (1 + IVA), 2)


# Estado estructural a partir de las construcciones del Catastro (INSPIRE conditionOfConstruction).
# «ruina» solo si TODAS las construcciones de la parcela están en ruina o demolidas.
BASE_SQL = """
WITH b AS (
  SELECT parcel_id,
         count(*) AS n,
         count(*) FILTER (WHERE condition_of_construction IN ('ruin','demolished')) AS n_ruin,
         count(*) FILTER (WHERE condition_of_construction = 'declined') AS n_declined
  FROM buildings GROUP BY parcel_id
), x AS (
  SELECT p.id, p.cadastral_ref, p.address, p.municipality_name, p.year_built, p.n_dwellings, p.built_area_m2,
         p.floors_max, p.abandonment_score AS score, p.abandonment_level AS level,
         p.abandonment_confidence AS confidence, p.abandonment_factors AS factors, p.worst_condition,
         m.ine_code, ST_X(p.centroid) AS lon, ST_Y(p.centroid) AS lat,
         CASE WHEN b.n > 0 AND b.n_ruin = b.n THEN 'ruina'
              WHEN COALESCE(b.n_ruin,0) > 0 THEN 'parcialmente_en_ruina'
              WHEN COALESCE(b.n_declined,0) > 0 THEN 'deteriorada'
              WHEN b.n > 0 THEN 'en_pie'
              ELSE 'sin_datos' END AS structure,
         c.id AS case_id, c.code AS case_code, s.label AS stage_label, s.color AS stage_color,
         (SELECT t.status FROM legal_tasks t WHERE t.case_id = c.id AND t.kind = 'nota_simple' AND t.status <> 'cancelada'
           ORDER BY t.created_at DESC LIMIT 1) AS nota_status
  FROM parcels p
  LEFT JOIN b ON b.parcel_id = p.id
  LEFT JOIN municipalities m ON m.id = p.municipality_id
  LEFT JOIN cases c ON c.parcel_id = p.id AND c.deleted_at IS NULL
  LEFT JOIN pipeline_stages s ON s.id = c.stage_id
  WHERE p.process_status = 'processed' AND p.is_residential IS TRUE
), y AS (
  SELECT x.*,
         CASE WHEN structure = 'ruina' THEN 'ruina'
              WHEN level = 'pendiente_revision' OR score IS NULL THEN 'pendiente'
              WHEN score >= CAST(:min_score AS double precision) THEN 'prioritaria'
              WHEN score >= 15 THEN 'revisar'
              ELSE 'sin_indicios' END AS tier
  FROM x
)
"""


@router.get("/classification")
def classification(
    municipality: str | None = None,
    tier: Literal["prioritaria", "revisar", "sin_indicios", "ruina", "pendiente", "todas"] = "todas",
    min_score: float = 35,
    q: str | None = None,
    sin_nota: bool = False,
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    _: User = Depends(current_user),
):
    min_score = max(15.0, min(100.0, min_score))
    limit = max(1, min(200, limit))
    params: dict = {"min_score": min_score, "ine": municipality, "tier": tier, "q": f"%{(q or '').strip()}%", "limit": limit, "offset": max(0, offset)}
    where = ["(CAST(:ine AS text) IS NULL OR ine_code = CAST(:ine AS text))"]
    if q and q.strip():
        where.append("(cadastral_ref ILIKE :q OR address ILIKE :q)")
    filt = " AND ".join(where)
    counts = dict(db.execute(text(BASE_SQL + f"SELECT tier, count(*) FROM y WHERE {filt} GROUP BY tier"), params).all())
    item_where = filt + ("" if tier == "todas" else " AND tier = :tier")
    if sin_nota:
        item_where += " AND nota_status IS NULL"
    total = db.scalar(text(BASE_SQL + f"SELECT count(*) FROM y WHERE {item_where}"), params) or 0
    rows = db.execute(
        text(
            BASE_SQL
            + f"""SELECT * FROM y WHERE {item_where}
                 ORDER BY array_position(ARRAY['prioritaria','revisar','pendiente','sin_indicios','ruina'], tier),
                          score DESC NULLS LAST, year_built ASC NULLS LAST, cadastral_ref
                 LIMIT :limit OFFSET :offset"""
        ),
        params,
    ).mappings().all()
    items = []
    for r in rows:
        d = dict(r)
        d["id"] = str(d["id"])
        d["case_id"] = str(d["case_id"]) if d["case_id"] else None
        items.append(d)
    return {
        "counts": {t: int(counts.get(t, 0)) for t in TIERS},
        "total": int(total),
        "items": items,
        "min_score": min_score,
        "nota_simple_eur": nota_simple_estimate(),
        "budget_category": BUDGET_CATEGORY,
    }


class NotaSimpleBody(BaseModel):
    parcel_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)


@router.post("/classification/nota-simple")
def queue_nota_simple(body: NotaSimpleBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    """Prepara expediente + tarea «Solicitar nota simple» para cada vivienda elegida."""
    parcels = db.scalars(select(Parcel).where(Parcel.id.in_(body.parcel_ids))).all()
    found = {p.id for p in parcels}
    skipped: list[dict] = [{"id": str(i), "reason": "parcela no encontrada"} for i in body.parcel_ids if i not in found]

    ruin_ids = {
        r[0]
        for r in db.execute(
            text(
                """SELECT parcel_id FROM buildings WHERE parcel_id = ANY(:ids) GROUP BY parcel_id
                   HAVING count(*) = count(*) FILTER (WHERE condition_of_construction IN ('ruin','demolished'))"""
            ),
            {"ids": list(found)},
        ).all()
    }

    todo: list[tuple[Parcel, Case | None]] = []
    already = 0
    for p in parcels:
        if p.is_residential is not True:
            skipped.append({"id": str(p.id), "rc": p.cadastral_ref, "reason": "uso no residencial"})
            continue
        if p.id in ruin_ids:
            skipped.append({"id": str(p.id), "rc": p.cadastral_ref, "reason": "el Catastro la registra en ruina"})
            continue
        case = db.scalar(select(Case).where(Case.parcel_id == p.id, Case.deleted_at.is_(None)))
        if case is not None:
            open_task = db.scalar(
                select(LegalTask.id).where(LegalTask.case_id == case.id, LegalTask.kind == "nota_simple", LegalTask.status != "cancelada")
            )
            if open_task:
                already += 1
                continue
        todo.append((p, case))

    unit = nota_simple_estimate()
    estimate = round(unit * len(todo), 2)
    try:
        costs.check_budget(db, BUDGET_CATEGORY, estimate)
    except costs.BudgetExceeded as e:
        raise HTTPException(
            402,
            f"{e}. Para preparar {len(todo)} nota(s) simple(s) hacen falta unos {estimate:.2f} € (IVA incluido) "
            f"en el presupuesto «{BUDGET_CATEGORY}».",
        )

    stage = db.scalar(select(PipelineStage).where(PipelineStage.key == "titularidad_pendiente"))
    first = db.scalar(select(PipelineStage).where(PipelineStage.key == "detectado"))
    if stage is None or first is None:
        raise HTTPException(500, "Faltan los estados del CRM «detectado» o «titularidad_pendiente»")
    t = LEGAL_TASK_TEMPLATES["nota_simple"]
    created_cases = tasks = 0
    for p, case in todo:
        if case is None:
            case = crawler.create_case_for_parcel(db, p, stage, origin="clasificacion", created_by=user)
            created_cases += 1
            audit.record(db, action="crear", entity_type="case", entity_id=case.id, case_id=case.id, actor=user,
                         summary=f"Expediente creado desde la clasificación ({p.abandonment_score or 0:.0f}/100) para pedir nota simple")
        else:
            current = db.get(PipelineStage, case.stage_id) if case.stage_id else None
            if current is None or (not current.is_terminal and current.position < stage.position):
                case.stage_id = stage.id
        db.add(LegalTask(case_id=case.id, kind="nota_simple", title=t["title"], instructions=t["instructions"],
                         legal_basis=t["legal_basis"], official_url=t["official_url"], cost_estimate_eur=t["cost_estimate_eur"],
                         created_by=user.id))
        audit.record(db, action="crear", entity_type="legal_task", case_id=case.id, actor=user,
                     summary=f"Nota simple preparada desde la clasificación (≈{unit:.2f} € IVA incl.) – requiere gestión humana")
        recompute_case_scores(db, case)
        tasks += 1
    db.commit()
    return {"tasks_created": tasks, "cases_created": created_cases, "already_queued": already, "skipped": skipped,
            "estimate_eur": estimate, "unit_eur": unit}
