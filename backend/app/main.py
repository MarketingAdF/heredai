import logging
from contextlib import asynccontextmanager
from logging.handlers import RotatingFileHandler
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routers import admin, analytics, cases, catastro, classification, map, notices, territory
from app.core.config import get_settings
from app.core.db import SessionLocal
from app.services.seed import seed

settings = get_settings()

# Registro de errores: consola + fichero rotativo (logs/app.log)
Path("logs").mkdir(exist_ok=True)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
_fh = RotatingFileHandler("logs/app.log", maxBytes=5_000_000, backupCount=5, encoding="utf-8")
_fh.setLevel(logging.WARNING)
_fh.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
logging.getLogger().addHandler(_fh)
log = logging.getLogger("app")


@asynccontextmanager
async def lifespan(_: FastAPI):
    with SessionLocal() as db:
        seed(db)
        _first_run_import(db)
    yield


def _first_run_import(db) -> None:
    """Primera instalación: si no hay municipios, encola la importación de límites del IGN
    (todas las provincias) y la activación de las zonas iniciales. No bloquea el arranque."""
    from datetime import datetime, timedelta, timezone

    from sqlalchemy import func, select, update

    from app.models import JobRun, Municipality

    if not settings.auto_import_on_first_run or db.scalar(select(func.count()).select_from(Municipality)):
        return
    # Una importación «en cola/en curso» de hace más de 1 h no sigue viva (p. ej. se encoló
    # sin Redis o el servidor se reinició): se marca como error para poder relanzarla.
    stale = datetime.now(timezone.utc) - timedelta(hours=1)
    pending = (JobRun.automation_key == "importacion_municipios", JobRun.status.in_(("queued", "running")))
    db.execute(
        update(JobRun)
        .where(*pending, JobRun.created_at < stale)
        .values(status="error", finished_at=datetime.now(timezone.utc), error="Sin terminar tras 1 h; se relanza en el arranque")
    )
    db.commit()
    if db.scalar(select(func.count()).select_from(JobRun).where(*pending)):
        return
    run = None
    try:
        from app.workers.celery_app import celery_app

        run = JobRun(automation_key="importacion_municipios", task_name="app.workers.tasks.import_municipalities", status="queued", triggered_by="primer_arranque", params={})
        db.add(run)
        db.commit()
        celery_app.send_task("app.workers.tasks.import_municipalities", kwargs={"job_run_id": str(run.id), "triggered_by": "primer_arranque"})
        log.info("Primer arranque: importación de municipios encolada")
    except Exception as e:  # noqa: BLE001 – sin Redis, se lanza manualmente desde Rastreo
        db.rollback()
        if run is not None and run.id is not None:
            # El registro ya se guardó: que no quede «en cola» para siempre.
            db.execute(update(JobRun).where(JobRun.id == run.id).values(status="error", finished_at=datetime.now(timezone.utc), error=f"No se pudo encolar: {e}"[:500]))
            db.commit()
        log.warning("No se pudo encolar la importación inicial de municipios: %s", e)


app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description=(
        "API de Heredai: detección e investigación de viviendas en desuso en España y gestión de oportunidades. "
        "Solo usa fuentes públicas o vías legítimas; los datos protegidos se gestionan mediante tareas "
        "con intervención humana. Documentación interactiva en /docs."
    ),
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origin_list, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

for r in (admin.router, territory.router, catastro.router, map.router, cases.router, classification.router, notices.router, analytics.router):
    app.include_router(r)


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("Error no controlado en %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Error interno. Consulta logs/app.log."})


@app.get("/api/health")
def health():
    return {"status": "ok", "app": settings.app_name}
