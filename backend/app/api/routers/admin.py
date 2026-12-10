"""Autenticación, dashboard, automatizaciones, informes, costes, fuentes y usuarios."""
import uuid
from datetime import date, datetime, timedelta, timezone

from croniter import croniter
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.api.deps import ROLE_RANK, current_user, require
from app.core.db import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models import (
    Automation, Budget, Case, ContactLead, DailyReport, DataSource, Deal, JobRun, LegalTask, Municipality, Ownership, Parcel, PipelineStage, SourceQuery, Succession, User,
)
from app.services import audit, costs, reports

router = APIRouter(prefix="/api", tags=["administración"])


# ---------------- Auth ----------------


@router.post("/auth/login")
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    u = db.scalar(select(User).where(User.email == form.username.lower().strip()))
    if not u or not u.active or not verify_password(form.password, u.password_hash):
        raise HTTPException(401, "Credenciales incorrectas")
    u.last_login_at = datetime.now(timezone.utc)
    audit.record(db, action="login", entity_type="user", entity_id=u.id, actor=u, summary="Inicio de sesión")
    db.commit()
    return {"access_token": create_access_token(str(u.id), u.role), "token_type": "bearer", "user": user_dict(u)}


def user_dict(u: User) -> dict:
    return {"id": str(u.id), "email": u.email, "full_name": u.full_name, "role": u.role, "active": u.active, "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    return user_dict(user)


class UserBody(BaseModel):
    email: EmailStr
    full_name: str
    role: str = "analyst"
    password: str = Field(min_length=10)


@router.get("/users")
def users(db: Session = Depends(get_db), _: User = Depends(require("admin"))):
    return [user_dict(u) for u in db.scalars(select(User).order_by(User.email)).all()]


@router.post("/users", status_code=201)
def create_user(body: UserBody, db: Session = Depends(get_db), admin: User = Depends(require("admin"))):
    if body.role not in ROLE_RANK:
        raise HTTPException(422, "Rol no válido")
    if db.scalar(select(User).where(User.email == body.email.lower())):
        raise HTTPException(409, "Ya existe")
    u = User(email=body.email.lower(), full_name=body.full_name, role=body.role, password_hash=hash_password(body.password))
    db.add(u)
    audit.record(db, action="crear_usuario", entity_type="user", actor=admin, summary=f"Usuario {body.email} ({body.role})")
    db.commit()
    return user_dict(u)


class UserPatch(BaseModel):
    role: str | None = None
    active: bool | None = None
    password: str | None = Field(default=None, min_length=10)


@router.patch("/users/{uid}")
def patch_user(uid: uuid.UUID, body: UserPatch, db: Session = Depends(get_db), admin: User = Depends(require("admin"))):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404)
    if body.role:
        u.role = body.role
    if body.active is not None:
        u.active = body.active
    if body.password:
        u.password_hash = hash_password(body.password)
    audit.record(db, action="actualizar_usuario", entity_type="user", entity_id=u.id, actor=admin, summary=f"Usuario {u.email} actualizado")
    db.commit()
    return user_dict(u)


# ---------------- Dashboard ----------------


@router.get("/dashboard")
def dashboard(municipality: str | None = None, db: Session = Depends(get_db), _: User = Depends(current_user)):
    mid = None
    if municipality:
        m = db.scalar(select(Municipality).where(Municipality.ine_code == municipality))
        if not m:
            raise HTTPException(404)
        mid = m.id
    pf = (lambda q: q.where(Parcel.municipality_id == mid)) if mid else (lambda q: q)
    cf = (lambda q: q.where(Case.municipality_id == mid)) if mid else (lambda q: q)
    n = lambda q: db.scalar(q) or 0  # noqa: E731
    stage_ids = dict(db.execute(select(PipelineStage.key, PipelineStage.id)).all())
    contacted_keys = ["primer_contacto", "en_conversacion", "interesado_vender", "visita_pendiente", "oferta_realizada", "negociacion", "comprado"]
    base_case = select(func.count()).select_from(Case).where(Case.deleted_at.is_(None))
    kpis = {
        "parcels_detected": n(pf(select(func.count()).select_from(Parcel))),
        "parcels_processed": n(pf(select(func.count()).select_from(Parcel).where(Parcel.process_status.in_(("processed", "discarded"))))),
        "parcels_pending": n(pf(select(func.count()).select_from(Parcel).where(Parcel.process_status == "pending"))),
        "possible_abandoned": n(pf(select(func.count()).select_from(Parcel).where(Parcel.abandonment_level.in_(("indicios_medios", "indicios_altos"))))),
        "cases": n(cf(base_case)),
        "owners_identified": n(cf(select(func.count(func.distinct(Case.id))).select_from(Case).join(Ownership, Ownership.parcel_id == Case.parcel_id).where(Case.deleted_at.is_(None)))),
        "successions_pending": n(cf(select(func.count(func.distinct(Succession.case_id))).select_from(Succession).join(Case, Case.id == Succession.case_id).where(Succession.status.in_(("sin_verificar", "desconocida", "comunidad_hereditaria", "en_tramitacion", "yacente")), Case.deleted_at.is_(None)))),
        "contacts_found": n(cf(select(func.count()).select_from(ContactLead).join(Case, Case.id == ContactLead.case_id).where(ContactLead.validation_status.in_(("identidad_confirmada", "coincidencia_probable"))))),
        "contacts_made": n(cf(base_case.where(Case.stage_id.in_([stage_ids[k] for k in contacted_keys if k in stage_ids])))),
        "owners_interested": n(cf(base_case.where(Case.stage_id.in_([stage_ids[k] for k in ("interesado_vender", "visita_pendiente", "oferta_realizada", "negociacion", "comprado") if k in stage_ids])))),
        "offers_made": n(cf(select(func.count()).select_from(Deal).join(Case, Case.id == Deal.case_id).where(Deal.kind == "oferta"))),
        "deals_closed": n(cf(base_case.where(Case.stage_id == stage_ids.get("comprado")))),
    }
    by_stage = db.execute(cf(select(PipelineStage.label, PipelineStage.color, func.count(Case.id)).select_from(PipelineStage).outerjoin(Case, (Case.stage_id == PipelineStage.id) & Case.deleted_at.is_(None)).group_by(PipelineStage.label, PipelineStage.color, PipelineStage.position).order_by(PipelineStage.position))).all()
    by_level = db.execute(pf(select(Parcel.abandonment_level, func.count()).where(Parcel.abandonment_level.is_not(None)).group_by(Parcel.abandonment_level))).all()
    geo = db.execute(
        text(
            """SELECT m.ccaa_name, m.province_name, m.name, m.ine_code, m.coverage_status,
                      (SELECT count(*) FROM parcels p WHERE p.municipality_id = m.id) AS parcels,
                      (SELECT count(*) FROM parcels p WHERE p.municipality_id = m.id AND p.process_status IN ('processed','discarded')) AS processed,
                      (SELECT count(*) FROM cases c WHERE c.municipality_id = m.id AND c.deleted_at IS NULL) AS cases
               FROM municipalities m WHERE m.research_active OR EXISTS (SELECT 1 FROM parcels p WHERE p.municipality_id = m.id)
               ORDER BY m.research_active DESC, cases DESC LIMIT 200"""
        )
    ).all()
    since = datetime.now(timezone.utc) - timedelta(days=30)
    daily = db.execute(
        text(
            """SELECT d::date AS day,
                 (SELECT count(*) FROM parcels p WHERE p.processed_at::date = d::date) AS processed,
                 (SELECT count(*) FROM cases c WHERE c.created_at::date = d::date) AS cases,
                 (SELECT count(*) FROM source_queries q WHERE q.created_at::date = d::date AND NOT q.ok) AS errors
               FROM generate_series(CAST(:since AS date), CAST(now() AS date), interval '1 day') d ORDER BY d"""
        ),
        {"since": since.date()},
    ).all()
    open_tasks = n(select(func.count()).select_from(LegalTask).where(LegalTask.status.in_(("pendiente", "en_curso", "esperando_respuesta"))))
    errors_24h = n(select(func.count()).select_from(SourceQuery).where(SourceQuery.ok.is_(False), SourceQuery.created_at > datetime.now(timezone.utc) - timedelta(hours=24)))
    return {
        "kpis": kpis,
        "by_stage": [{"label": l, "color": c, "count": k} for l, c, k in by_stage],
        "by_abandonment_level": [{"level": l, "count": k} for l, k in by_level],
        "geography": [{"ccaa": r[0], "province": r[1], "municipality": r[2], "ine": r[3], "coverage": r[4], "parcels": r[5], "processed": r[6], "cases": r[7]} for r in geo],
        "daily": [{"day": r[0].isoformat(), "processed": r[1], "cases": r[2], "errors": r[3]} for r in daily],
        "open_legal_tasks": open_tasks,
        "integration_errors_24h": errors_24h,
        "costs_30d": costs.summary(db, 30)["total_eur"],
    }


# ---------------- Automatizaciones ----------------


def auto_dict(a: Automation, db: Session) -> dict:
    last = db.scalar(select(JobRun).where(JobRun.automation_key == a.key).order_by(JobRun.created_at.desc()).limit(1))
    return {
        "id": str(a.id), "key": a.key, "name": a.name, "description": a.description, "enabled": a.enabled, "cron": a.cron, "config": a.config,
        "requires_credentials": a.requires_credentials, "may_incur_cost": a.may_incur_cost,
        "last_run_at": a.last_run_at.isoformat() if a.last_run_at else None, "next_run_at": a.next_run_at.isoformat() if a.next_run_at else None,
        "last_status": last.status if last else None, "last_error": (last.error or "")[:300] if last else None,
    }


@router.get("/automations")
def automations(db: Session = Depends(get_db), _: User = Depends(current_user)):
    return [auto_dict(a, db) for a in db.scalars(select(Automation).order_by(Automation.name)).all()]


class AutoPatch(BaseModel):
    enabled: bool | None = None
    cron: str | None = None
    config: dict | None = None


@router.patch("/automations/{key}")
def patch_automation(key: str, body: AutoPatch, db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    a = db.scalar(select(Automation).where(Automation.key == key))
    if not a:
        raise HTTPException(404)
    if body.cron is not None:
        if not croniter.is_valid(body.cron):
            raise HTTPException(422, "Expresión cron no válida")
        a.cron, a.next_run_at = body.cron, None
    if body.enabled is not None:
        if body.enabled and a.may_incur_cost:
            b = db.scalar(select(Budget).where(Budget.category == ("ia" if "ia" in a.key else "apis")))
            if not b or float(b.monthly_limit_eur or 0) <= 0:
                raise HTTPException(412, "Esta automatización genera coste: configura antes un presupuesto autorizado en Costes")
        a.enabled = body.enabled
        a.next_run_at = None
    if body.config is not None:
        a.config = body.config
    audit.record(db, action="automatizacion", entity_type="automation", entity_id=a.id, actor=user, summary=f"{a.name}: {body.model_dump(exclude_none=True)}")
    db.commit()
    return auto_dict(a, db)


@router.post("/automations/{key}/run")
def run_automation(key: str, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    from app.workers.tasks import enqueue

    a = db.scalar(select(Automation).where(Automation.key == key))
    if not a:
        raise HTTPException(404)
    if key in ("busqueda_web",):
        raise HTTPException(422, "La búsqueda web se lanza desde un expediente concreto con base legal")
    run = enqueue(db, key, user.email)
    return {"job_run_id": str(run.id)}


@router.get("/job-runs")
def job_runs(automation: str | None = None, limit: int = 100, db: Session = Depends(get_db), _: User = Depends(current_user)):
    q = select(JobRun)
    if automation:
        q = q.where(JobRun.automation_key == automation)
    rows = db.scalars(q.order_by(JobRun.created_at.desc()).limit(min(limit, 500))).all()
    return [
        {"id": str(r.id), "automation_key": r.automation_key, "task_name": r.task_name, "status": r.status, "created_at": r.created_at.isoformat(), "started_at": r.started_at.isoformat() if r.started_at else None, "finished_at": r.finished_at.isoformat() if r.finished_at else None, "result": r.result, "error": r.error, "source_key": r.source_key, "cost_eur": r.cost_eur, "retries": r.retries, "triggered_by": r.triggered_by, "params": r.params}
        for r in rows
    ]


# ---------------- Informes ----------------


@router.get("/reports")
def list_reports(db: Session = Depends(get_db), _: User = Depends(current_user)):
    return [{"id": str(r.id), "date": r.report_date.isoformat(), "scope": r.scope, "created_at": r.created_at.isoformat(), "summary": {k: v for k, v in r.data.items() if not isinstance(v, (list, dict))}} for r in db.scalars(select(DailyReport).order_by(DailyReport.report_date.desc()).limit(120)).all()]


@router.post("/reports/generate")
def generate_report(day: date | None = None, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    r = reports.generate(db, day)
    return {"id": str(r.id), "date": r.report_date.isoformat()}


@router.get("/reports/{rid}")
def get_report(rid: uuid.UUID, format: str = "json", db: Session = Depends(get_db), _: User = Depends(current_user)):
    r = db.get(DailyReport, rid)
    if not r:
        raise HTTPException(404)
    if format == "md":
        return Response(r.markdown, media_type="text/markdown; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="informe_{r.report_date}.md"'})
    if format == "csv":
        return Response(reports.to_csv(r.data), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="informe_{r.report_date}.csv"'})
    return {"id": str(r.id), "date": r.report_date.isoformat(), "data": r.data, "markdown": r.markdown}


# ---------------- Costes ----------------


@router.get("/costs")
def cost_summary(days: int = 30, db: Session = Depends(get_db), _: User = Depends(current_user)):
    from app.services.storage import get_storage

    s = costs.summary(db, days)
    s["storage_bytes"] = get_storage().usage_bytes()
    s["external_queries_30d"] = dict(db.execute(select(SourceQuery.source_key, func.count()).where(SourceQuery.created_at > datetime.now(timezone.utc) - timedelta(days=days)).group_by(SourceQuery.source_key)).all())
    return s


class BudgetBody(BaseModel):
    monthly_limit_eur: float = Field(ge=0)
    daily_limit_eur: float = Field(ge=0)
    hard_stop: bool = True


@router.put("/costs/budgets/{category}")
def set_budget(category: str, body: BudgetBody, db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    b = db.scalar(select(Budget).where(Budget.category == category))
    if not b:
        b = Budget(category=category)
        db.add(b)
    b.monthly_limit_eur, b.daily_limit_eur, b.hard_stop, b.authorized_by = body.monthly_limit_eur, body.daily_limit_eur, body.hard_stop, user.email
    audit.record(db, action="presupuesto", entity_type="budget", actor=user, summary=f"Presupuesto {category}: {body.monthly_limit_eur} €/mes, {body.daily_limit_eur} €/día")
    db.commit()
    return {"ok": True}


# ---------------- Fuentes y trazabilidad ----------------


@router.get("/sources")
def sources(db: Session = Depends(get_db), _: User = Depends(current_user)):
    since = datetime.now(timezone.utc) - timedelta(days=1)
    rows = db.execute(text("SELECT source_key, count(*), sum(CASE WHEN ok THEN 1 ELSE 0 END) FROM source_queries WHERE created_at > :s GROUP BY source_key"), {"s": since}).all()
    stats = {k: {"queries_24h": n, "ok_24h": int(ok or 0)} for k, n, ok in rows}
    return [
        {"key": s.key, "name": s.name, "kind": s.kind, "url": s.url, "terms_url": s.terms_url, "licence": s.licence, "cost": s.cost, "automation": s.automation, "limits": s.limits, "status": s.status, "last_check_at": s.last_check_at.isoformat() if s.last_check_at else None, "last_check_result": s.last_check_result, **stats.get(s.key, {"queries_24h": 0, "ok_24h": 0})}
        for s in db.scalars(select(DataSource).order_by(DataSource.kind, DataSource.name)).all()
    ]


@router.post("/sources/check")
def check_sources_now(db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    from app.services.health import check_all

    return check_all(db)


@router.get("/source-queries")
def source_queries(source: str | None = None, only_errors: bool = False, limit: int = 200, db: Session = Depends(get_db), _: User = Depends(require("analyst"))):
    q = select(SourceQuery)
    if source:
        q = q.where(SourceQuery.source_key == source)
    if only_errors:
        q = q.where(SourceQuery.ok.is_(False))
    return [
        {"id": str(r.id), "created_at": r.created_at.isoformat(), "source_key": r.source_key, "operation": r.operation, "params": r.params, "ok": r.ok, "status_code": r.status_code, "error": r.error, "duration_ms": r.duration_ms, "via": r.via, "actor": r.actor, "purpose": r.purpose}
        for r in db.scalars(q.order_by(SourceQuery.created_at.desc()).limit(min(limit, 1000))).all()
    ]


@router.get("/audit-log")
def audit_log(limit: int = 200, db: Session = Depends(get_db), _: User = Depends(require("admin"))):
    from app.models import Activity

    return [{"id": str(a.id), "created_at": a.created_at.isoformat(), "actor": a.actor_label, "action": a.action, "entity_type": a.entity_type, "entity_id": a.entity_id, "summary": a.summary} for a in db.scalars(select(Activity).order_by(Activity.created_at.desc()).limit(min(limit, 2000))).all()]
