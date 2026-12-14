from celery import Celery
from celery.schedules import crontab

from app.core.config import get_settings

s = get_settings()
celery_app = Celery("inmo", broker=s.redis_url, backend=s.redis_url, include=["app.workers.tasks"])
celery_app.conf.update(
    timezone=s.scheduler_timezone,
    enable_utc=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_default_queue="default",
    task_routes={"app.workers.tasks.daily_crawl": {"queue": "crawl"}, "app.workers.tasks.atom_import": {"queue": "crawl"}},
    # El despachador revisa cada minuto qué automatizaciones (tabla `automations`) tocan.
    beat_schedule={
        "dispatcher": {"task": "app.workers.tasks.dispatcher", "schedule": 60.0},
        # Cada noche: calle, comercio y valor de los expedientes nuevos o con datos de más de 90 días.
        "oportunidades": {"task": "app.workers.tasks.refresh_opportunities", "schedule": crontab(hour=4, minute=30)},
    },
)
