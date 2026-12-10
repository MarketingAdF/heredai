#!/usr/bin/env bash
# Arranque para el plan GRATUITO de Render (un solo servicio, 512 MB).
# Lanza en el mismo servicio:
#   1. el trabajador de tareas con el planificador incluido (Celery worker -B), en segundo plano;
#   2. la API (uvicorn), en primer plano.
# Las migraciones NO se aplican aquí: se aplican a mano en Supabase.
# Debe haber UNA sola instancia (si no, las tareas programadas se duplican).
set -euo pipefail

celery -A app.workers.celery_app worker -B \
  -Q default,crawl -c 1 \
  --without-gossip --without-mingle \
  --loglevel=INFO --schedule /tmp/celerybeat-schedule &

exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
