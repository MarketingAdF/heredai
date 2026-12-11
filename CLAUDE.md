# HEREDAI – guía para Claude Code

HEREDAI es una plataforma web centrada **exclusivamente en viviendas en desuso** en España:
detecta viviendas con datos públicos (Catastro, IGN, PNOA), identifica su referencia
catastral, gestiona la investigación de titularidad **por vías legítimas**, documenta
situaciones hereditarias y lleva las oportunidades en un CRM propio. Interfaz y
documentación en español. Usuario final: despacho jurídico (no técnico).

## Repositorio

Único repositorio del proyecto: `https://github.com/MarketingAdF/heredai` (privado, rama `main`).
Es el `origin` de esta carpeta. No subir a ningún otro repositorio ni tocar otros proyectos.

## Base de datos: Supabase propio (leer `docs/SUPABASE.md`)

- La BD de trabajo es un **proyecto de Supabase exclusivo de HEREDAI** (PostgreSQL + PostGIS),
  conectado por `DATABASE_URL` (Session pooler) en `.env`. Solo se usa como PostgreSQL:
  ni API REST, ni Auth, ni claves `anon`/`service_role`.
- **Prohibido tocar el Supabase del hub de /FUNDACIONES** ni ningún otro proyecto de Supabase.
  No usar el conector MCP de Supabase de la sesión (está ligado a la cuenta del hub): la BD de
  HEREDAI solo se modifica con migraciones de Alembic que aplica el usuario.
- **Cada vez que un cambio toque la BD** (migración nueva en `backend/alembic/versions/`):
  1. Toda tabla nueva activa RLS en la misma migración (`ENABLE ROW LEVEL SECURITY`, sin políticas).
  2. **Sin Docker** (decisión del usuario). Generar el SQL de esa migración con Alembic en
     modo offline (`alembic upgrade <anterior>:<nueva> --sql`, envuelto en `BEGIN; ... COMMIT;`)
     y guardarlo como `backend/alembic/sql/NNN_<descripcion>.sql` (numeración correlativa;
     nunca editar uno ya aplicado). Explicar al usuario, paso a paso y en lenguaje no técnico,
     que lo pegue en **SQL Editor** del proyecto `heredai` de Supabase (`docs/SUPABASE.md` §4).
  3. Darle la consulta de comprobación (§5) con el resultado esperado (versión nueva, nº de
     tablas, `tablas_sin_rls = 0` y lo propio de la migración), actualizando §5 si cambia.
  4. **Pedirle que confirme el resultado** antes de dar el cambio por terminado o seguir con
     otro que dependa de él.
- `MIGRATE_ON_START=false`: el backend no migra solo al arrancar.
- Las pruebas usan un PostGIS local desechable (base `inmo_test`), nunca Supabase. En este
  ordenador no hay PostgreSQL ni Docker en uso: si no se pueden ejecutar, decirlo.

## Estructura

- `backend/` – FastAPI (síncrono), SQLAlchemy 2.1 + GeoAlchemy2, PostgreSQL 16 + PostGIS 3.4,
  Alembic, Celery 5 + Redis, conectores a fuentes oficiales en `app/connectors/`.
- `frontend/` – Next.js 16 (Turbopack), React 19, TypeScript 5 (fijado; no subir a 7),
  Tailwind v4, MapLibre GL 5. Lee `frontend/AGENTS.md` antes de tocar Next.
- `docs/` – FUENTES (matriz de fuentes), ARQUITECTURA, INSTALACION, CREDENCIALES,
  CUMPLIMIENTO, API, LIMITACIONES, REGISTRO_ERRORES, capturas/.
- `docker-compose.yml` – Redis, MinIO, backend, worker, beat, frontend (PostGIS local solo con el perfil `localdb`).

## Marca

Nombre visible «Heredai». Logotipo en `frontend/components/Logo.tsx` y `docs/marca/`; paleta
(vinho, areia, bege, verde) como tokens en `frontend/app/globals.css`. Ver `docs/marca/README.md`.
La página de revisión de diseño (artefacto) se genera desde `revision-diseno/` (ignorada en Git).

## Comandos

```bash
# Backend (desde backend/)
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp ../.env.example .env            # rellenar SECRET_KEY, FIELD_ENCRYPTION_KEY, ADMIN_*, HTTP_USER_AGENT
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --port 8000
.venv/bin/celery -A app.workers.celery_app worker -Q default,crawl -c 2   # ¡colas default,crawl!
.venv/bin/celery -A app.workers.celery_app beat
.venv/bin/pytest -q                # 57 pruebas; usa la BD separada inmo_test (TEST_DATABASE_URL)

# Frontend (desde frontend/)
npm ci && npm run dev              # http://localhost:3000 (reenvía /api a BACKEND_URL)
npm run lint                       # tsc --noEmit
npm run test:styles                # valida los 8 estilos de mapa con el validador de MapLibre
npm run build
```

Primer arranque con la BD vacía: se encola la importación de los 8.132 municipios del IGN
(≈3 min) y se activan León capital (INE 24089) y Lugo capital (INE 27028).

## Reglas que no se pueden romper (requisitos del cliente)

- No inventar APIs, endpoints, resultados ni datos; no simular conexiones; no mostrar cifras
  ficticias. Si una fuente no responde, se dice y no se rellena el hueco.
- Solo fuentes públicas o vías legítimas. No obtener titulares, NIF ni domicilios por accesos
  no autorizados. Los datos protegidos se gestionan con tareas humanas (nota simple, etc.).
- No eludir bloqueos de las fuentes: **un único User-Agent honesto** (`HTTP_USER_AGENT`), ritmo
  mínimo entre peticiones, nada de rotar identidades ni proxies. Nunca desactivar TLS.
- No vincular personas e inmuebles por coincidencias; no identificar familiares por apellidos;
  la falta de información no es prueba de fallecimiento; no asumir ausencia de herederos.
- Sin decisiones jurídicas ni comunicaciones automáticas. Nada que genere coste sin
  presupuesto autorizado (la API devuelve 412).
- Solo viviendas: la API rechaza expedientes sobre parcelas no residenciales (422).
- Terminología visible: «desuso», no «abandono» (los identificadores internos
  `abandonment_*` se mantienen para no migrar la BD).
- No romper funcionalidades existentes; ejecutar pruebas antes de cada commit.
- Nunca subir `.env` ni secretos al repositorio.

## Detalles técnicos que ya costaron un error

- MapLibre: `transformStyle` solo existe en `setStyle`; el mapa se crea con estilo vacío.
  Las expresiones `zoom` deben ir en el nivel superior de interpolate/step.
- Tailwind v4: las clases propias usadas con `@apply` se declaran con `@utility`.
- Next 16: `params` asíncronos (en páginas cliente usar `useParams`), `middleware` → `proxy`,
  no existe `next lint`.
- El Catastro corta conexiones de forma intermitente desde IP de nube; el mapa tiene un
  «relé» por el navegador (`/api/catastro/relay`). Los fallos de teselas muestran un aviso
  breve, no un error de vista.
- Las pruebas fijan `AUTO_IMPORT_ON_FIRST_RUN=false` para no encolar tareas reales.

## Pendiente

1. Desplegar en internet según `docs/DESPLIEGUE.md`, **todo en planes gratuitos** (decisión
   del usuario): Render Free (Frankfurt, `render.yaml`: un solo servicio web que ejecuta API +
   worker con beat `-B` vía `backend/start-render-free.sh`; `heredai-web` Next.js free con
   `BACKEND_URL` fijado al construir; Redis free) + Supabase (BD y Storage). Sin Netlify
   (decisión del usuario: todo en Render). Sin Docker. Una sola instancia de la API.
2. Importar en Supabase los datos de la entrega del 11-12-2026 (`heredai-importar-datos.sql`,
   190 anuncios BOE, rastreo de León y Lugo, 13 expedientes): usa metacomandos de psql y
   pesa 10 MB, no cabe en el SQL Editor; requiere los 8.132 municipios ya importados.
3. Piloto de León (BOP, BOCYL, palabras clave): lo entregará el otro chat cuando esté probado.
4. Conectores de catastros forales (País Vasco y Navarra, 524 municipios).
5. Probar IA (Anthropic) y búsqueda web (Brave) cuando haya claves y presupuesto.
