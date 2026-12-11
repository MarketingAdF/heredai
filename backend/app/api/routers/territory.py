"""Municipios, cobertura y motor de rastreo."""
import uuid

from fastapi import APIRouter, Depends, HTTPException
from geoalchemy2.shape import to_shape
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from app.api.deps import current_user, require
from app.connectors.base import QueryContext
from app.core.db import get_db
from app.core.territory_codes import PROVINCES
from app.models import ExplorationCell, Municipality, User
from app.services import audit, crawler, territory

router = APIRouter(prefix="/api", tags=["territorio y rastreo"])


def muni_dict(m: Municipality, with_bbox: bool = False, db: Session | None = None) -> dict:
    d = {
        "id": str(m.id),
        "ine_code": m.ine_code,
        "name": m.name,
        "province_code": m.province_code,
        "province_name": m.province_name,
        "ccaa_name": m.ccaa_name,
        "cadastre_regime": m.cadastre_regime,
        "cadastre_code": m.cadastre_code,
        "coverage_status": m.coverage_status,
        "research_active": m.research_active,
        "priority": m.priority,
        "ring_width_m": m.ring_width_m,
        "sectors_per_ring": m.sectors_per_ring,
        "stats": m.stats or {},
        "last_run_at": m.last_run_at.isoformat() if m.last_run_at else None,
        "center": list(to_shape(m.center).coords[0]) if m.center is not None else None,
        "center_source": m.center_source,
    }
    if with_bbox and m.geom is not None:
        d["bbox"] = list(to_shape(m.geom).bounds)
    return d


@router.get("/municipalities")
def list_municipalities(q: str | None = None, active: bool | None = None, province: str | None = None, limit: int = 50, db: Session = Depends(get_db), _: User = Depends(current_user)):
    stmt = select(Municipality)
    if q:
        stmt = stmt.where(or_(Municipality.name.ilike(f"%{q}%"), Municipality.ine_code == q))
    if active is not None:
        stmt = stmt.where(Municipality.research_active.is_(active))
    if province:
        stmt = stmt.where(Municipality.province_code == province)
    rows = db.scalars(stmt.order_by(Municipality.research_active.desc(), Municipality.priority.desc(), Municipality.name).limit(min(limit, 500))).all()
    return [muni_dict(m, True) for m in rows]


@router.get("/municipalities/coverage")
def coverage(db: Session = Depends(get_db), _: User = Depends(current_user)):
    total = db.scalar(select(func.count()).select_from(Municipality)) or 0
    by_status = dict(db.execute(select(Municipality.coverage_status, func.count()).group_by(Municipality.coverage_status)).all())
    with_opps = db.scalar(text("SELECT count(DISTINCT municipality_id) FROM cases WHERE deleted_at IS NULL AND municipality_id IS NOT NULL")) or 0
    return {
        "municipalities_loaded": total,
        "municipalities_spain_reference": 8132,
        "provinces_reference": len(PROVINCES),
        "by_status": by_status,
        "with_opportunities": with_opps,
        **territory.coverage_breakdown(db),
    }


@router.get("/municipalities/{ine}")
def get_municipality(ine: str, db: Session = Depends(get_db), _: User = Depends(current_user)):
    m = db.scalar(select(Municipality).where(Municipality.ine_code == ine))
    if not m:
        raise HTTPException(404, "Municipio no cargado")
    return muni_dict(m, True)


class MunicipalityPatch(BaseModel):
    research_active: bool | None = None
    priority: int | None = None
    ring_width_m: int | None = Field(default=None, ge=100, le=2000)
    sectors_per_ring: int | None = Field(default=None, ge=4, le=64)
    center_lon: float | None = None
    center_lat: float | None = None


@router.patch("/municipalities/{ine}")
def patch_municipality(ine: str, body: MunicipalityPatch, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    m = db.scalar(select(Municipality).where(Municipality.ine_code == ine))
    if not m:
        raise HTTPException(404, "Municipio no cargado")
    changes = body.model_dump(exclude_none=True)
    for k in ("research_active", "priority", "ring_width_m", "sectors_per_ring"):
        if k in changes:
            setattr(m, k, changes[k])
    if body.research_active and m.coverage_status == "available":
        m.coverage_status = "pending"
    if body.center_lon is not None and body.center_lat is not None:
        db.execute(text("UPDATE municipalities SET center = ST_SetSRID(ST_MakePoint(:x,:y),4326), center_source='manual' WHERE id=:id"), {"x": body.center_lon, "y": body.center_lat, "id": m.id})
        db.commit()
        db.refresh(m)
        from app.services.crawler import reorder_from_center

        reorder_from_center(db, m)  # la búsqueda pendiente empieza por el nuevo centro
    audit.record(db, action="actualizar", entity_type="municipality", entity_id=m.id, actor=user, summary=f"Configuración de {m.name}: {changes}")
    db.commit()
    db.refresh(m)
    return muni_dict(m, True)


@router.post("/municipalities/import")
def import_municipalities(provinces: list[str] | None = None, db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    """Importa límites municipales del IGN (todas las provincias si no se indican)."""
    from app.models import JobRun
    from app.workers.celery_app import celery_app

    run = JobRun(automation_key="importacion_municipios", task_name="app.workers.tasks.import_municipalities", status="queued", triggered_by=user.email, params={"provinces": provinces})
    db.add(run)
    db.commit()
    celery_app.send_task("app.workers.tasks.import_municipalities", kwargs={"job_run_id": str(run.id), "triggered_by": user.email, "provinces": provinces})
    return {"job_run_id": str(run.id)}


# ---------------- Rastreo ----------------


@router.get("/crawler/status")
def crawler_status(db: Session = Depends(get_db), _: User = Depends(current_user)):
    ms = db.scalars(select(Municipality).where(Municipality.research_active.is_(True)).order_by(Municipality.priority.desc())).all()
    out = []
    for m in ms:
        crawler.refresh_municipality_stats(db, m)
        errors = db.scalars(select(ExplorationCell).where(ExplorationCell.municipality_id == m.id, ExplorationCell.status == "error").limit(20)).all()
        d = muni_dict(m, True)
        d["recent_errors"] = [{"ring": c.ring, "sector": c.sector, "error": c.last_error, "attempts": c.attempts} for c in errors]
        out.append(d)
    from app.models import Automation

    a = db.scalar(select(Automation).where(Automation.key == "rastreo_diario"))
    return {"municipalities": out, "schedule": {"enabled": a.enabled, "cron": a.cron, "next_run_at": a.next_run_at.isoformat() if a and a.next_run_at else None, "last_run_at": a.last_run_at.isoformat() if a and a.last_run_at else None, "config": a.config} if a else None}


@router.post("/crawler/{ine}/plan")
def plan(ine: str, replace: bool = False, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    m = db.scalar(select(Municipality).where(Municipality.ine_code == ine))
    if not m:
        raise HTTPException(404, "Municipio no cargado")
    try:
        n = crawler.plan_municipality(db, m, replace)
    except ValueError as e:
        raise HTTPException(409, str(e))
    audit.record(db, action="planificar", entity_type="municipality", entity_id=m.id, actor=user, summary=f"Plan de exploración de {m.name}: {n} celdas")
    db.commit()
    return {"cells": n}


@router.post("/crawler/{ine}/run")
def run_now(ine: str, max_cells: int = 5, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    from app.workers.tasks import enqueue

    run = enqueue(db, "rastreo_diario", user.email, ine=ine, max_cells_per_municipality=max_cells)
    return {"job_run_id": str(run.id)}


@router.post("/crawler/{ine}/import-atom")
def import_atom(ine: str, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    from app.workers.tasks import enqueue

    run = enqueue(db, "importacion_atom", user.email, ine=ine)
    return {"job_run_id": str(run.id)}


@router.get("/crawler/{ine}/cells")
def cells(ine: str, status: str | None = None, db: Session = Depends(get_db), _: User = Depends(current_user)):
    m = db.scalar(select(Municipality).where(Municipality.ine_code == ine))
    if not m:
        raise HTTPException(404)
    q = select(ExplorationCell).where(ExplorationCell.municipality_id == m.id)
    if status:
        q = q.where(ExplorationCell.status == status)
    rows = db.scalars(q.order_by(func.coalesce(ExplorationCell.priority_override, 0).desc(), ExplorationCell.order_index).limit(20000)).all()
    return [
        {"id": str(c.id), "ring": c.ring, "sector": c.sector, "order_index": c.order_index, "priority_override": c.priority_override, "status": c.status, "parcels_found": c.parcels_found, "candidates": c.candidates, "last_error": c.last_error, "processed_at": c.processed_at.isoformat() if c.processed_at else None}
        for c in rows
    ]


class PriorityBody(BaseModel):
    priority: int | None = None
    ring_from: int | None = None
    ring_to: int | None = None
    sectors: list[int] | None = None
    cell_ids: list[uuid.UUID] | None = None


@router.post("/crawler/{ine}/priority")
def set_priority(ine: str, body: PriorityBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    """Cambia la prioridad de celdas (por id, por rango de anillos o por sectores)."""
    m = db.scalar(select(Municipality).where(Municipality.ine_code == ine))
    if not m:
        raise HTTPException(404)
    q = select(ExplorationCell).where(ExplorationCell.municipality_id == m.id)
    if body.cell_ids:
        q = q.where(ExplorationCell.id.in_(body.cell_ids))
    if body.ring_from is not None:
        q = q.where(ExplorationCell.ring >= body.ring_from)
    if body.ring_to is not None:
        q = q.where(ExplorationCell.ring <= body.ring_to)
    if body.sectors:
        q = q.where(ExplorationCell.sector.in_(body.sectors))
    n = 0
    for c in db.scalars(q).all():
        c.priority_override = body.priority
        n += 1
    audit.record(db, action="priorizar", entity_type="municipality", entity_id=m.id, actor=user, summary=f"Prioridad {body.priority} aplicada a {n} celdas de {m.name}")
    db.commit()
    return {"updated": n}


@router.post("/crawler/{ine}/cells/{cell_id}/reset")
def reset_cell(ine: str, cell_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    c = db.get(ExplorationCell, cell_id)
    if not c:
        raise HTTPException(404)
    c.status, c.attempts, c.last_error = "pending", 0, None
    db.commit()
    return {"ok": True}
