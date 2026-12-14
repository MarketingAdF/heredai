"""Tareas asíncronas. Cada ejecución queda registrada en `job_runs` (estado, fechas,
resultado, errores, fuente, coste y reintentos)."""
from __future__ import annotations

import functools
import logging
import traceback
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from croniter import croniter
from sqlalchemy import and_, func, select, text
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext, SourceError, SourceUnreachable
from app.core.config import get_settings
from app.core.db import SessionLocal
from app.models import Automation, Case, CostEntry, DataSource, JobRun, LegalTask, Municipality, Parcel, PipelineStage, Person, SourceQuery
from app.services import audit, cadastre_service, crawler, reports
from app.services.legal import LEGAL_TASK_TEMPLATES
from app.workers.celery_app import celery_app

log = logging.getLogger(__name__)


def _now():
    return datetime.now(timezone.utc)


def tracked(automation_key: str, source_key: str | None = None):
    """Decorador: crea/actualiza el JobRun y captura errores sin perder el registro."""

    def deco(fn):
        @functools.wraps(fn)
        def wrapper(self, job_run_id: str | None = None, triggered_by: str = "scheduler", **params):
            db: Session = SessionLocal()
            try:
                run = db.get(JobRun, uuid.UUID(job_run_id)) if job_run_id else None
                if run is not None and run.status != "queued":
                    # Mensaje repetido: con acks_late, si el servidor se reinicia a mitad de una
                    # tarea (p. ej. por falta de memoria en el plan gratuito), Redis la vuelve a
                    # entregar y se repetiría en bucle tumbando la API. Solo se ejecuta una vez.
                    if run.status == "running":
                        run.status, run.finished_at = "error", _now()
                        run.error = "Interrumpida por un reinicio del servidor; no se repite automáticamente. Relánzala a mano si hace falta."
                        db.commit()
                    log.warning("Tarea %s omitida: su registro %s ya estaba en estado %s", automation_key, job_run_id, run.status)
                    return {"omitida": True, "estado_previo": run.status}
                if run is None:
                    run = JobRun(automation_key=automation_key, task_name=fn.__name__, triggered_by=triggered_by, params=params, source_key=source_key)
                    db.add(run)
                run.status, run.started_at, run.retries = "running", _now(), self.request.retries if self.request else 0
                db.commit()
                ctx = QueryContext(actor=f"automatizacion:{automation_key}", purpose=automation_key, job_run_id=run.id)
                cfg = {}
                auto = db.scalar(select(Automation).where(Automation.key == automation_key))
                if auto:
                    cfg = dict(auto.config or {})
                cfg.update(params)
                result = fn(db, ctx, cfg) or {}
                run = db.get(JobRun, run.id)
                run.status, run.finished_at, run.result = "success", _now(), result
                run.cost_eur = float(db.scalar(select(func.coalesce(func.sum(CostEntry.amount_eur), 0)).where(CostEntry.job_run_id == run.id)) or 0)
                if auto:
                    auto.last_run_at = run.finished_at
                db.commit()
                return result
            except Exception as e:  # registrar siempre el error
                db.rollback()
                run = db.get(JobRun, run.id) if "run" in locals() and run is not None else None
                if run is not None:
                    run.status, run.finished_at = "error", _now()
                    run.error = f"{type(e).__name__}: {e}\n{traceback.format_exc()[-3000:]}"
                    db.commit()
                log.exception("Tarea %s fallida", automation_key)
                raise
            finally:
                db.close()

        return wrapper

    return deco


@celery_app.task(bind=True)
def dispatcher(self):
    """Lanza las automatizaciones activas cuya expresión cron ha vencido."""
    tz = ZoneInfo(get_settings().scheduler_timezone)
    now = datetime.now(tz)
    launched = []
    with SessionLocal() as db:
        for a in db.scalars(select(Automation).where(Automation.enabled.is_(True))).all():
            if a.next_run_at is None:
                a.next_run_at = croniter(a.cron, now).get_next(datetime)
                continue
            if a.next_run_at <= now:
                if not _credentials_ok(a):
                    a.next_run_at = croniter(a.cron, now).get_next(datetime)
                    db.add(JobRun(automation_key=a.key, task_name=a.task_name, status="skipped", error=f"Faltan credenciales: {a.requires_credentials}", finished_at=_now()))
                    continue
                running = db.scalar(select(func.count()).select_from(JobRun).where(JobRun.automation_key == a.key, JobRun.status.in_(("queued", "running")), JobRun.created_at > _now() - timedelta(hours=12)))
                a.next_run_at = croniter(a.cron, now).get_next(datetime)
                if running:
                    continue
                run = JobRun(automation_key=a.key, task_name=a.task_name, status="queued", triggered_by="scheduler")
                db.add(run)
                db.flush()
                celery_app.send_task(a.task_name, kwargs={"job_run_id": str(run.id), "triggered_by": "scheduler"})
                launched.append(a.key)
        db.commit()
    return {"launched": launched}


def _credentials_ok(a: Automation) -> bool:
    s = get_settings()
    if a.key == "analisis_imagenes_ia":
        return bool(s.anthropic_api_key)
    if a.key == "busqueda_web":
        return bool(s.brave_search_api_key)
    return True


def enqueue(db: Session, key: str, triggered_by: str, **params) -> JobRun:
    a = db.scalar(select(Automation).where(Automation.key == key))
    if a is None:
        raise ValueError("Automatización desconocida")
    run = JobRun(automation_key=key, task_name=a.task_name, status="queued", triggered_by=triggered_by, params=params)
    db.add(run)
    db.commit()
    celery_app.send_task(a.task_name, kwargs={"job_run_id": str(run.id), "triggered_by": triggered_by, **params})
    return run


# ---------------- Tareas ----------------


@celery_app.task(bind=True, max_retries=2, default_retry_delay=600)
@tracked("rastreo_diario", "catastro_inspire")
def daily_crawl(db, ctx, cfg):
    return crawler.run_daily(
        db,
        ctx,
        max_cells_per_municipality=int(cfg.get("max_cells_per_municipality", 50)),
        auto_case_threshold=float(cfg.get("auto_case_threshold", 35)),
        only_ine=cfg.get("ine"),
    )


@celery_app.task(bind=True)
@tracked("detalle_inmuebles", "catastro_ovc")
def enrich_properties(db, ctx, cfg):
    """Detalle no protegido de cada inmueble (uso, superficie, año, planta/puerta) para las viviendas
    ya analizadas, empezando por las de mayor índice de desuso. Se detiene si el Catastro no responde."""
    limit = int(cfg.get("max_parcels_per_day", 300))
    q = (
        select(Parcel)
        .where(Parcel.process_status == "processed", Parcel.is_residential.is_(True), Parcel.raw["ovc_detalle"].is_(None))
        .order_by(Parcel.abandonment_score.desc().nulls_last(), Parcel.year_built.asc().nulls_last())
        .limit(limit)
    )
    out = {"ok": 0, "sin_datos": 0, "errores": 0, "detenido": None}
    for p in db.scalars(q).all():
        try:
            st = cadastre_service.enrich_parcel_ovc(db, p, ctx)
        except SourceUnreachable as e:
            db.rollback()
            out["detenido"] = str(e)[:300]
            break
        key = "ok" if st == "ok" else "sin_datos" if st == "sin_datos" else "errores"
        out[key] += 1
    return out


@celery_app.task(bind=True)
@tracked("anuncios_oficiales", "boe")
def official_notices(db, ctx, cfg):
    """Anuncios del BOE: herencias sin herederos conocidos (abintestato), herencias yacentes y bienes
    de titularidad desconocida. Revisa los últimos días y avanza hacia atrás sin repetir."""
    from app.services import notices

    return notices.scan(db, ctx, days_back=int(cfg.get("days_back", 1095)), max_days=int(cfg.get("max_days_per_run", 1100)))


@celery_app.task(bind=True)
@tracked("importacion_atom", "catastro_inspire")
def atom_import(db, ctx, cfg):
    out = {}
    q = select(Municipality).where(Municipality.research_active.is_(True), Municipality.cadastre_regime == "comun")
    if cfg.get("ine"):
        q = select(Municipality).where(Municipality.ine_code == cfg["ine"])
    for m in db.scalars(q).all():
        try:
            out[m.ine_code] = crawler.import_municipality_atom(db, m, ctx)
        except SourceError as e:
            db.rollback()
            out[m.ine_code] = {"error": str(e)}
    return out


@celery_app.task(bind=True)
@tracked("importacion_municipios", "ign_au")
def import_municipalities(db, ctx, cfg):
    from app.services.territory import ensure_initial_zones, import_all

    result = import_all(db, ctx, cfg.get("provinces"))
    # Zonas iniciales de investigación: León capital y Lugo capital (municipios).
    result["zonas_activas"] = ensure_initial_zones(db, ctx)
    return result


@celery_app.task(bind=True)
@tracked("recalculo_indices")
def recompute_scores(db, ctx, cfg):
    from app.services.case_service import recompute_case_scores

    n = 0
    for c in db.scalars(select(Case).where(Case.deleted_at.is_(None))).all():
        recompute_case_scores(db, c)
        n += 1
    db.commit()
    return {"cases": n}


@celery_app.task(bind=True)
@tracked("preparar_consultas")
def prepare_registry_tasks(db, ctx, cfg):
    stage = db.scalar(select(PipelineStage).where(PipelineStage.key == "titularidad_pendiente"))
    if not stage:
        return {"created": 0}
    created = 0
    t = LEGAL_TASK_TEMPLATES["nota_simple"]
    for c in db.scalars(select(Case).where(Case.stage_id == stage.id, Case.deleted_at.is_(None))).all():
        exists = db.scalar(select(LegalTask.id).where(LegalTask.case_id == c.id, LegalTask.kind == "nota_simple", LegalTask.status != "cancelada"))
        if exists:
            continue
        db.add(LegalTask(case_id=c.id, kind="nota_simple", title=t["title"], instructions=t["instructions"], legal_basis=t["legal_basis"], official_url=t["official_url"], cost_estimate_eur=t["cost_estimate_eur"]))
        audit.record(db, action="crear", entity_type="legal_task", case_id=c.id, actor_label="automatizacion", summary="Consulta registral preparada (nota simple) – requiere gestión humana")
        created += 1
    db.commit()
    return {"created": created}


@celery_app.task(bind=True)
@tracked("deduplicacion")
def deduplicate(db, ctx, cfg):
    rows = db.execute(
        text("SELECT parcel_id, array_agg(id ORDER BY created_at) FROM cases WHERE deleted_at IS NULL AND parcel_id IS NOT NULL GROUP BY parcel_id HAVING count(*) > 1")
    ).all()
    flagged = []
    for parcel_id, ids in rows:
        keep, dups = ids[0], ids[1:]
        for d in dups:
            audit.record(db, action="duplicado", entity_type="case", entity_id=d, case_id=d, actor_label="automatizacion", summary=f"Posible duplicado del expediente {keep} (misma parcela). Revisar y fusionar manualmente.")
        flagged.append({"parcel": str(parcel_id), "keep": str(keep), "duplicates": [str(x) for x in dups]})
    db.commit()
    return {"groups": len(flagged), "detail": flagged[:50]}


@celery_app.task(bind=True)
@tracked("recordatorios")
def followup_reminders(db, ctx, cfg):
    today = datetime.now(ZoneInfo(get_settings().scheduler_timezone)).date()
    due = db.scalars(select(Case).where(Case.deleted_at.is_(None), Case.next_followup_at.is_not(None), Case.next_followup_at <= today)).all()
    for c in due:
        audit.record(db, action="recordatorio", entity_type="case", entity_id=c.id, case_id=c.id, actor_label="automatizacion", summary=f"Seguimiento vencido ({c.next_followup_at.isoformat()}): {c.next_action or 'sin acción definida'}")
    overdue_tasks = db.scalar(select(func.count()).select_from(LegalTask).where(LegalTask.status.in_(("pendiente", "en_curso")), LegalTask.due_date < today)) or 0
    db.commit()
    return {"followups_due": len(due), "legal_tasks_overdue": overdue_tasks}


@celery_app.task(bind=True)
@tracked("informe_diario")
def daily_report(db, ctx, cfg):
    from datetime import date

    d = date.fromisoformat(cfg["date"]) if cfg.get("date") else None
    rep = reports.generate(db, d)
    return {"report_id": str(rep.id), "date": rep.report_date.isoformat()}


@celery_app.task(bind=True)
@tracked("comprobacion_fuentes")
def check_sources(db, ctx, cfg):
    from app.services.health import check_all

    return check_all(db)


@celery_app.task(bind=True)
@tracked("purga_retencion")
def retention_purge(db, ctx, cfg):
    s = get_settings()
    cut_q = _now() - timedelta(days=s.retention_source_queries_days)
    n_q = db.execute(SourceQuery.__table__.delete().where(SourceQuery.created_at < cut_q)).rowcount
    cut_p = _now() - timedelta(days=s.retention_discarded_persons_days)
    persons = db.scalars(select(Person).where(Person.deleted_at.is_not(None), Person.deleted_at < cut_p)).all()
    for p in persons:
        db.delete(p)
    db.commit()
    return {"source_queries_purged": n_q, "persons_purged": len(persons)}


@celery_app.task(bind=True)
@tracked("analisis_imagenes_ia", "anthropic")
def ai_image_analysis(db, ctx, cfg):
    from app.models import Evidence
    from app.services import ai, cadastre_service, costs

    if not ai.ai_enabled():
        return {"skipped": "ANTHROPIC_API_KEY no configurada"}
    limit = int(cfg.get("max_per_day", 20))
    analysed = db.scalars(select(Evidence.parcel_id).where(Evidence.kind == "ia_analisis")).all()
    q = (
        select(Parcel)
        .join(Case, Case.parcel_id == Parcel.id)
        .where(Case.deleted_at.is_(None), Parcel.geom.is_not(None), Parcel.id.not_in(analysed) if analysed else True)
        .order_by(Parcel.abandonment_score.desc().nulls_last())
        .limit(limit)
    )
    done, errors = 0, []
    for p in db.scalars(q).all():
        case = db.scalar(select(Case).where(Case.parcel_id == p.id, Case.deleted_at.is_(None)))
        try:
            ai.analyze_parcel_image(db, p, ctx, case_id=case.id if case else None)
            cadastre_service.score_parcel(db, p)
            db.commit()
            done += 1
        except costs.BudgetExceeded as e:
            db.rollback()
            errors.append(str(e))
            break
        except Exception as e:  # noqa: BLE001
            db.rollback()
            errors.append(f"{p.cadastral_ref}: {e}")
    return {"analysed": done, "errors": errors}


@celery_app.task(bind=True)
@tracked("busqueda_web", "brave_search")
def web_research(db, ctx, cfg):
    """Solo se ejecuta para solicitudes explícitas (case_id + person_id + legal_basis)."""
    from app.services.case_service import run_contact_research

    if not cfg.get("case_id") or not cfg.get("person_id") or not cfg.get("legal_basis"):
        return {"skipped": "La búsqueda web solo se lanza bajo petición con expediente, persona y base legal"}
    return run_contact_research(db, uuid.UUID(cfg["case_id"]), uuid.UUID(cfg["person_id"]), cfg["legal_basis"], ctx, cfg.get("actor"))


@celery_app.task(name="app.workers.tasks.refresh_opportunities")
def refresh_opportunities(only_missing: bool = True):
    """Calle, comercio y valor de cada expediente; recalcula el índice comercial y las estrellas."""
    from app.services.case_service import refresh_opportunities as run

    with SessionLocal() as db:
        return run(db, QueryContext(actor="sistema", purpose="indice_comercial"), only_missing=only_missing)

