# API

La API REST está en `http://<servidor>:8000/api`. La documentación interactiva
(OpenAPI/Swagger) se genera automáticamente en **`/docs`** y el esquema en `/openapi.json`.

## Autenticación

```bash
curl -X POST http://localhost:8000/api/auth/login \
  -d "username=admin@tu-dominio.es&password=..."
# → {"access_token": "...", "token_type": "bearer", "user": {...}}
curl http://localhost:8000/api/auth/me -H "Authorization: Bearer <token>"
```

Roles (de menos a más permisos): `viewer`, `agent`, `analyst`, `admin`.

## Errores

- `401` sin sesión o token caducado · `403` rol insuficiente · `404` no existe
- `409` ya existe un expediente para esa parcela (`detail.case_id` indica cuál)
- `412` la acción genera coste y no hay presupuesto autorizado
- `422` datos no válidos o regla de cumplimiento (p. ej. fallecimiento sin documento)
- `502/503` una fuente externa no respondió: el mensaje indica cuál y en qué paso;
  la aplicación **nunca** rellena el hueco con datos inventados.

## Teselas vectoriales

`GET /api/tiles/{municipalities|cells|parcels}/{z}/{x}/{y}.pbf` (Mapbox Vector Tile,
generadas por PostGIS). Requieren sesión.

## Rutas

### Administración

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/auth/login` | Inicio de sesión (formulario username/password) → token JWT |
| GET | `/api/auth/me` | Usuario actual |
| GET | `/api/users` | Lista de usuarios (admin) |
| POST | `/api/users` | Crear usuario (admin) |
| PATCH | `/api/users/{uid}` | Modificar rol, nombre, contraseña o estado (admin) |
| GET | `/api/dashboard` | Indicadores reales del panel (filtro opcional `municipality`) |
| GET | `/api/automations` | Automatizaciones programadas con próxima ejecución |
| PATCH | `/api/automations/{key}` | Activar/desactivar, cambiar cron o configuración (exige presupuesto si genera coste) |
| POST | `/api/automations/{key}/run` | Ejecutar una automatización ahora |
| GET | `/api/job-runs` | Historial de ejecuciones (estado, duración, resultado, error, coste) |
| GET | `/api/reports` | Informes diarios generados |
| POST | `/api/reports/generate` | Generar el informe de un día |
| GET | `/api/reports/{rid}` | Informe (JSON, `?format=md` o `?format=csv`) |
| GET | `/api/costs` | Costes por categoría y día, presupuestos, almacenamiento y consultas externas |
| PUT | `/api/costs/budgets/{category}` | Autorizar presupuesto mensual/diario de una categoría (admin) |
| GET | `/api/sources` | Fuentes de datos con licencia, coste, límites y último estado |
| POST | `/api/sources/check` | Comprobar ahora la disponibilidad de cada fuente |
| GET | `/api/source-queries` | Registro de consultas a fuentes externas |
| GET | `/api/audit-log` | Registro de auditoría de acciones |

### Catastro

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/catastro/at` | Parcela en unas coordenadas (Catastro OVC + INSPIRE), con estado por paso |
| GET | `/api/catastro/parcel/{rc}` | Datos públicos de una referencia catastral |
| POST | `/api/catastro/relay` | Recibe una respuesta original del Catastro obtenida por el navegador y la valida |
| GET | `/api/parcels/{parcel_id}` | Parcela guardada (geometría, edificios, inmuebles, índice) |
| GET | `/api/search` | Búsqueda global: dirección (CartoCiudad), RC, municipio, expediente |
| GET | `/api/geocode/find` | Geocodificar un candidato de CartoCiudad |

### CRM y expedientes

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/pipeline-stages` | Etapas del CRM |
| POST | `/api/pipeline-stages` | Crear etapa (admin) |
| PATCH | `/api/pipeline-stages/{stage_id}` | Renombrar, recolorear u ordenar etapa (admin) |
| GET | `/api/cases` | Lista de expedientes con filtros, orden y paginación |
| POST | `/api/cases` | Crear ficha a partir de una parcela o RC (409 si ya existe) |
| GET | `/api/cases/{case_id}` | Ficha completa |
| PATCH | `/api/cases/{case_id}` | Modificar etapa, estado, responsable, prioridad, valores… |
| DELETE | `/api/cases/{case_id}` | Archivar expediente |
| GET | `/api/cases/{case_id}/activity` | Historial del expediente |
| POST | `/api/cases/{case_id}/notes` | Añadir nota, visita, llamada, enlace o transcripción |
| PATCH | `/api/notes/{note_id}` | Editar nota |
| DELETE | `/api/notes/{note_id}` | Borrar nota |
| POST | `/api/cases/{case_id}/attachments` | Subir foto, documento o audio |
| GET | `/api/attachments/{att_id}/content` | Descargar adjunto |
| DELETE | `/api/attachments/{att_id}` | Borrar adjunto |
| POST | `/api/cases/{case_id}/parties` | Vincular persona con rol y nivel de evidencia |
| DELETE | `/api/parties/{party_id}` | Desvincular persona |
| POST | `/api/cases/{case_id}/ownerships` | Registrar titularidad desde fuente legítima con fecha (verificada solo con documento) |
| GET | `/api/persons/{person_id}` | Ficha de persona (analista o superior) |
| DELETE | `/api/persons/{person_id}` | Derecho de supresión: anonimizar (admin) |
| POST | `/api/persons/{person_id}/life-status` | Estado vital (fallecimiento solo con documento) |
| GET | `/api/persons/{person_id}/export` | Derecho de acceso/portabilidad: exportar datos de la persona (admin) |
| POST | `/api/cases/{case_id}/successions` | Registrar situación sucesoria |
| PATCH | `/api/successions/{sid}` | Actualizar situación sucesoria |
| POST | `/api/cases/{case_id}/contact-leads` | Registrar vía de contacto con su fuente |
| PATCH | `/api/contact-leads/{lead_id}` | Validar o descartar una vía de contacto |
| POST | `/api/cases/{case_id}/web-research` | Búsqueda web contextual (requiere clave, presupuesto y base legal) |
| POST | `/api/cases/{case_id}/deals` | Registrar operación/estimación económica |
| POST | `/api/cases/{case_id}/evidences` | Añadir evidencia (observación, visita, documento) |
| POST | `/api/cases/{case_id}/ai-analysis` | Analizar ortofoto/fotos con IA (requiere clave y presupuesto) |
| GET | `/api/legal-task-templates` | Plantillas de tareas legales (nota simple, defunción, últimas voluntades…) |
| POST | `/api/cases/{case_id}/legal-tasks` | Crear tarea legal desde plantilla |
| GET | `/api/legal-tasks` | Bandeja de tareas legales |
| PATCH | `/api/legal-tasks/{task_id}` | Actualizar estado/resultado de una tarea |

### Mapa

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/tiles/{layer}/{z}/{x}/{y}.pbf` | Teselas vectoriales: municipalities, cells, parcels |
| GET | `/api/map/cases.geojson` | Expedientes como GeoJSON para el mapa |

### Sistema

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Estado del servicio |

### Territorio y rastreo

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/municipalities` | Buscar municipios (8.132) por nombre, provincia o estado |
| GET | `/api/municipalities/coverage` | Cobertura territorial por estado y comunidad autónoma |
| GET | `/api/municipalities/{ine}` | Detalle de un municipio (límite, centro, estadísticas) |
| PATCH | `/api/municipalities/{ine}` | Activar/desactivar investigación, prioridad, ancho de anillo, sectores, centro |
| POST | `/api/municipalities/import` | Importar límites municipales del IGN (todas o algunas provincias) |
| GET | `/api/notices` | Anuncios oficiales (BOE) con filtros `kind`, `status`, `zone`, `province`, `urbanas`, `q`; recuentos y cobertura |
| PATCH | `/api/notices/{id}` | Revisar (`revisado`, `descartado`, `nuevo`) |
| POST | `/api/notices/{id}/locate` | Repetir la localización de los inmuebles |
| POST | `/api/notices/{id}/case` | Abrir o enlazar expediente del inmueble `match_index` (nota + evidencia) |
| POST | `/api/notices/reprocess` | Releer todos los anuncios (administrador) |
| GET | `/api/classification` | Clasificación de viviendas por nivel (`tier`, `min_score`, `municipality`, `q`, `sin_nota`) con recuentos |
| POST | `/api/classification/nota-simple` | Preparar notas simples para `parcel_ids` (crea expediente y tarea humana; 402 sin presupuesto) |
| GET | `/api/crawler/status` | Estado del rastreo: municipios activos, progreso, ETA, programación |
| POST | `/api/crawler/{ine}/plan` | Generar (o regenerar) el plan de anillos y sectores |
| POST | `/api/crawler/{ine}/run` | Procesar ahora las siguientes celdas (`max_cells`) |
| POST | `/api/crawler/{ine}/import-atom` | Importar el municipio completo desde INSPIRE ATOM |
| GET | `/api/crawler/{ine}/cells` | Celdas del plan con estado y resultados |
| POST | `/api/crawler/{ine}/priority` | Cambiar el orden: priorizar un anillo, sector o celda |
| POST | `/api/crawler/{ine}/cells/{cell_id}/reset` | Volver a poner una celda en cola |
