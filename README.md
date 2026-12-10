# HEREDAI

**HEREDAI** es una plataforma web centrada exclusivamente en **viviendas en desuso** en
España: las detecta con datos públicos, identifica su referencia catastral, investiga la
titularidad **por vías legítimas**, documenta situaciones hereditarias y gestiona las
oportunidades en un CRM propio.

- Solo viviendas: el rastreo descarta automáticamente las parcelas sin uso residencial y
  no se pueden abrir expedientes sobre ellas.
- Mapa de toda España desde el primer día (8.132 municipios, límites oficiales del IGN).
- Zonas iniciales de investigación: **León capital (INE 24089)** y **Lugo capital (INE 27028)**.
  Se activa cualquier otro municipio con un clic, sin reconstruir nada.
- Solo fuentes públicas y vías legítimas. Sin datos inventados ni cifras ficticias: si una
  fuente no responde, la aplicación lo dice y no rellena el hueco.

## Estado de la versión 1

| # | Objetivo | Estado |
|---|---|---|
| 1 | Abrir la aplicación | ✅ Inicio de sesión, 11 pantallas |
| 2 | Ver toda España | ✅ 8.132 municipios con estado de cobertura (disponible, foral pendiente, pendiente, en proceso, procesado, con oportunidades) |
| 3 | Cambiar entre vistas | ✅ 8 vistas: Estándar, Minimalista, Cartográfico, Satélite (PNOA), Híbrido, Terreno (3D), Catastral, Oscuro |
| 4 | Ampliar León y Lugo | ✅ Botones de zona y buscador global (Ctrl K) |
| 5 | Consultar parcelas y edificios del Catastro | ✅ OVC + INSPIRE (con relé desde el navegador si el servidor no llega) |
| 6 | Seleccionar una parcela | ✅ Clic en el mapa (zoom ≥ 15) o búsqueda por dirección/RC |
| 7 | Ver los datos públicos | ✅ RC, dirección, superficie, año, uso, estado de conservación, inmuebles |
| 8 | Crear una ficha | ✅ Desde el mapa o por RC (sin duplicados) |
| 9 | Guardarla en PostgreSQL | ✅ PostgreSQL 16 + PostGIS |
| 10 | Añadir fotos y notas | ✅ Fotos, documentos, audio, notas, visitas, llamadas, enlaces |
| 11 | Ver el avance territorial | ✅ Pantalla Rastreo: anillos, sectores, celdas, ETA, prioridades |
| 12 | Ver en el mapa las parcelas investigadas | ✅ Capas de parcelas y expedientes con agrupación |

Además: CRM con 16 etapas editables, bandeja de oportunidades con tres índices separados
(desuso de la vivienda, complejidad jurídica, interés comercial), motor de titularidad y herencias con niveles
de evidencia, tareas legales guiadas, panel con estadísticas reales, automatizaciones con
historial, informe diario exportable (Markdown/CSV), control de costes con presupuestos,
registro de fuentes y auditoría.

Lo que falta o depende de terceros está en [docs/LIMITACIONES.md](docs/LIMITACIONES.md).

## Puesta en marcha rápida

```bash
cp .env.example .env      # rellena SECRET_KEY, FIELD_ENCRYPTION_KEY, ADMIN_*, HTTP_USER_AGENT
docker compose up -d --build
# Aplicación: http://localhost:3000 · API: http://localhost:8000/docs
```

Instalación manual, pruebas y copias de seguridad: [docs/INSTALACION.md](docs/INSTALACION.md).

## Documentación

| Documento | Contenido |
|---|---|
| [FUENTES.md](docs/FUENTES.md) | Matriz de fuentes: datos, coste, API, automatización, restricciones, actualización, dificultad y estado comprobado |
| [ARQUITECTURA.md](docs/ARQUITECTURA.md) | Componentes, rastreo, mapa e índices |
| [INSTALACION.md](docs/INSTALACION.md) | Docker, instalación manual, pruebas |
| [CREDENCIALES.md](docs/CREDENCIALES.md) | Qué claves hacen falta y cómo conseguirlas |
| [CUMPLIMIENTO.md](docs/CUMPLIMIENTO.md) | RGPD/LOPDGDD: cómo está aplicado cada principio en el código |
| [API.md](docs/API.md) | Rutas de la API (y `/docs` interactivo) |
| [LIMITACIONES.md](docs/LIMITACIONES.md) | Limitaciones conocidas de la v1 |
| [REGISTRO_ERRORES.md](docs/REGISTRO_ERRORES.md) | Dónde se registran los errores y errores corregidos |

## Estructura

```
backend/    FastAPI, SQLAlchemy/GeoAlchemy2, Alembic, Celery, conectores y pruebas
frontend/   Next.js 16, React 19, TypeScript, Tailwind v4, MapLibre GL
docs/       Documentación
docker-compose.yml  PostGIS, Redis, MinIO, API, worker, beat y frontend
```

## Pruebas

- Backend: 44 pruebas (`cd backend && .venv/bin/pytest -q`). Los analizadores se prueban
  con **respuestas reales** del Catastro, IGN y CartoCiudad guardadas con su URL y fecha
  (`backend/tests/fixtures/MANIFEST.json`). Las pruebas de integración usan una base de
  datos separada.
- Frontend: comprobación de tipos, validación de los 8 estilos de mapa con el validador
  oficial de MapLibre y compilación de producción.

## Principios

No se obtienen titulares, NIF ni domicilios por accesos no autorizados; no se vinculan
personas e inmuebles por coincidencias; la falta de información no se interpreta como
fallecimiento; no se identifican familiares por apellidos; no hay decisiones jurídicas ni
comunicaciones automáticas; nada que genere coste se activa sin presupuesto autorizado.
Detalle en [docs/CUMPLIMIENTO.md](docs/CUMPLIMIENTO.md).
