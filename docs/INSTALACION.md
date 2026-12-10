# Instalación

## Opción A – Docker Compose (recomendada para servidor)

> Base de datos: primero crea el proyecto de Supabase y aplica su estructura siguiendo
> [SUPABASE.md](SUPABASE.md) (pasos 1–5). El backend no aplica migraciones solo al
> arrancar (`MIGRATE_ON_START=false`).

Requisitos: Docker 24+ con el plugin `compose`.

```bash
cp .env.example .env
# Edita .env: SECRET_KEY, FIELD_ENCRYPTION_KEY, ADMIN_EMAIL, ADMIN_PASSWORD,
# HTTP_USER_AGENT (con un contacto real) y, si usas MinIO, STORAGE_BACKEND=s3,
# S3_ACCESS_KEY y S3_SECRET_KEY.
docker compose up -d --build
```

- Aplicación: http://localhost:3000 (entra con ADMIN_EMAIL / ADMIN_PASSWORD).
- API y documentación interactiva: http://localhost:8000/docs
- Consola de MinIO: http://localhost:9001

En el primer arranque el backend aplica las migraciones, crea el administrador, las
16 etapas del CRM, las fuentes y las automatizaciones, y encola la importación de los
límites de los 8.132 municipios desde el IGN (≈ 3 minutos). Al terminar, León capital y
Lugo capital quedan activados como zonas de investigación y el rastreo diario empieza a
las 02:15 (hora de Madrid). Se puede lanzar antes desde **Rastreo → Ejecutar ahora**.

> El `docker-compose.yml` se ha validado (`docker compose config`), pero no se ha podido
> construir en el entorno de desarrollo porque no tenía el servicio Docker disponible.
> La instalación manual (opción B) es la que se ha probado de principio a fin.

## Opción B – Instalación manual (desarrollo)

Requisitos: Python 3.12+ (probado con 3.13), Node.js 20+ (probado con 22),
PostgreSQL 16 con PostGIS 3.4, Redis 7.

```bash
# Base de datos
sudo -u postgres psql -c "CREATE USER inmo WITH PASSWORD 'inmo';"
sudo -u postgres psql -c "CREATE DATABASE inmo OWNER inmo;"
sudo -u postgres psql -d inmo -c "CREATE EXTENSION postgis;"

# Backend
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
cp ../.env.example .env        # y edítalo
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --port 8000

# Trabajadores (otra terminal, en backend/)
.venv/bin/celery -A app.workers.celery_app worker -Q default,crawl -c 2 --loglevel=INFO
# Planificador (otra terminal, en backend/)
.venv/bin/celery -A app.workers.celery_app beat --loglevel=INFO

# Frontend (otra terminal)
cd frontend
npm ci
npm run dev            # desarrollo, http://localhost:3000
# producción: npm run build && npm start
```

Importante: el worker debe escuchar las colas `default` y `crawl` (`-Q default,crawl`).

## Pruebas

```bash
# Backend: crea una base de datos de pruebas separada (nunca usa la de trabajo)
sudo -u postgres psql -c "CREATE DATABASE inmo_test OWNER inmo;"
sudo -u postgres psql -d inmo_test -c "CREATE EXTENSION postgis;"
cd backend && .venv/bin/pytest -q          # 44 pruebas

# Frontend
cd frontend
npm run lint          # comprobación de tipos
npm run test:styles   # valida los 8 estilos de mapa con el validador oficial de MapLibre
npm run build
```

Variable opcional: `TEST_DATABASE_URL` (por defecto
`postgresql+psycopg://inmo:inmo@localhost:5432/inmo_test`).

## Activar más municipios

Pantalla **Rastreo → Activar municipio** (buscador de los 8.132 municipios) o
`PATCH /api/municipalities/{ine}` con `{"research_active": true}`. El plan de celdas se
genera solo en la siguiente ejecución. No hace falta reiniciar ni reconstruir nada.

## Copias de seguridad

- Base de datos: `pg_dump -Fc inmo > inmo-AAAAMMDD.dump`
- Ficheros: carpeta `backend/storage` (modo local) o el bucket S3.
