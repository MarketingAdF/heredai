# Arquitectura

```
Navegador (Next.js + MapLibre)
   │  /api/*  (mismo origen; Next reenvía al backend)
   ▼
FastAPI (backend/app)  ──►  PostgreSQL 16 + PostGIS 3.4  (datos, geometrías, teselas MVT)
   │                       ▲
   │ encola                │
   ▼                       │
Redis ◄── Celery worker (colas default, crawl) ── Celery beat (dispatcher cada 60 s)
   │
   └── Almacenamiento de ficheros: disco local o S3 compatible (MinIO/AWS)
```

## Backend (`backend/app`)

| Carpeta | Contenido |
|---|---|
| `core/` | configuración (`config.py`), sesión de base de datos, seguridad (JWT, bcrypt, cifrado Fernet de campos sensibles), códigos territoriales |
| `models/` | modelo de datos SQLAlchemy + GeoAlchemy2: `territory` (municipios, celdas de exploración), `cadastre` (parcelas, edificios, inmuebles), `people` (personas, titularidades, sucesiones, fincas registrales), `crm` (expedientes, etapas, notas, adjuntos, evidencias, contactos, operaciones, tareas legales), `ops` (usuarios, automatizaciones, ejecuciones, costes, presupuestos, fuentes, consultas, informes, auditoría) |
| `connectors/` | un conector por fuente oficial con identificación honesta (User-Agent configurable), ritmo mínimo entre peticiones, reintentos con espera y registro de cada consulta en `source_queries` |
| `services/` | lógica: rastreo territorial, índices, catastro, investigación, IA, búsqueda web, informes, costes, auditoría, almacenamiento, salud de fuentes |
| `workers/` | Celery: `dispatcher` lee la tabla `automations` (cron en zona Europe/Madrid) y encola tareas; cada ejecución queda en `job_runs` |
| `api/routers/` | `admin` (auth, usuarios, panel, automatizaciones, informes, costes, fuentes, auditoría), `territory` (municipios, rastreo), `catastro` (consultas, búsqueda, relé del navegador), `map` (teselas vectoriales, GeoJSON de expedientes), `cases` (CRM completo) |

Migraciones: Alembic (`backend/alembic`). Documentación interactiva de la API: `/docs`.

## Rastreo territorial

1. `plan_municipality` divide el término municipal (límite oficial IGN) en **anillos**
   concéntricos de ancho configurable alrededor del centro (CartoCiudad: población
   principal), y cada anillo en **sectores**; las celdas se ordenan del centro a la periferia.
2. Cada noche (02:15), `rastreo_diario` procesa cada municipio activo:
   parcelas y edificios INSPIRE → filtro residencial (HEREDAI solo trabaja con viviendas) → índice de desuso →
   expediente automático solo si supera el umbral. Si el municipio tiene importada la descarga
   ATOM completa, se procesan **todas** sus celdas en local esa misma noche; si no, se intenta
   la importación ATOM (como mucho una vez cada 7 días) y, mientras tanto, se consultan por WFS
   las siguientes 50 celdas (configurable en Automatizaciones → `max_cells`).
   Después (03:30), `detalle_inmuebles` consulta en el OVC (Consulta_DNPRC) los inmuebles de
   hasta 300 parcelas al día, empezando por las de mayor índice: dirección, uso, superficie,
   coeficiente y año de cada inmueble. Se detiene si el Catastro corta la conexión.
3. El progreso (celdas, parcelas, tiempo medio, ETA) se guarda y se ve en **Rastreo**;
   el orden y la prioridad se pueden cambiar, y las celdas con error se reintentan.
4. **Clasificación** (`/api/classification`): reparte las viviendas en *prioritarias* (en pie
   e índice ≥ umbral, 35 por defecto), *a revisar*, *pendientes*, *sin indicios* y *ruina*
   (el Catastro registra todos sus edificios en ruina o demolidos; se apartan). Desde ahí se
   prepara la nota simple: se abre o avanza el expediente y se crea la tarea humana
   `nota_simple`, comprobando antes el presupuesto `consultas_registrales` (402 si no alcanza).
   El gasto se anota al completar la tarea. No se paga ni se solicita nada automáticamente.
5. Activar otro municipio es un clic (o `PATCH /api/municipalities/{ine}`): no hay que
   reconstruir nada.

## Herencias y bienes sin dueño (BOE)

`anuncios_oficiales` (06:50) recorre los sumarios del BOE (secciones IV y V-B), elige por el
título los anuncios de abintestato, herencia yacente e investigación patrimonial, lee su XML y
guarda solo los campos publicados (`official_notices`). Los días revisados quedan en
`notice_scan_days`: cada ejecución mira los 3 últimos días y avanza hacia atrás hasta 3 años.
Cada inmueble se localiza por la referencia catastral publicada (hecho) o por la dirección
publicada con el portal exacto en CartoCiudad (indicio a verificar; si el número no coincide no
se asume). Desde la página **Herencias (BOE)** una persona revisa, descarta o abre expediente: se
añade una nota y una evidencia `anuncio_oficial` con el enlace al BOE. `POST /api/notices/reprocess`
relee todo con la versión actual del lector.

## Mapa

- 8 estilos base (`frontend/lib/mapStyles.ts`) independientes de las capas propias
  (`frontend/lib/overlays.ts`, prefijo `ii-`). Al cambiar de vista se fusionan las capas
  con `transformStyle`, conservando visibilidad y selección.
- Capas propias servidas como **teselas vectoriales** desde PostGIS (`ST_AsMVT`):
  municipios (todas las zooms), celdas (z ≥ 10), parcelas (z ≥ 12, polígonos z ≥ 15);
  expedientes como GeoJSON con agrupación (clustering).
- La última vista se guarda en el navegador.
- Relé del navegador: si el backend no alcanza el Catastro, el navegador consulta
  directamente el servicio JSON oficial (CORS abierto) y envía la respuesta original al
  backend (`POST /api/catastro/relay`), que la valida con el mismo analizador.

## Índices (tres puntuaciones separadas, 0–100)

- **A – Desuso de la vivienda**: estado de conservación catastral, antigüedad, análisis de imagen
  ponderado por su confianza y visitas presenciales (prevalecen). Sin datos →
  «pendiente de revisión». Con solo datos catastrales la confianza se limita a 0,35.
- **B – Complejidad jurídica**: situación del titular y de la sucesión, número de titulares,
  discrepancias.
- **C – Comercial**: superficie, parcela, margen estimado, contacto validado, interés de
  la propiedad, prioridad manual.

Cada puntuación guarda sus factores (qué suma y por qué) para que sea explicable.
