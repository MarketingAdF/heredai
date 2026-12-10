# Registro de errores

## Dónde se registran los errores en funcionamiento

| Qué | Dónde |
|---|---|
| Errores no controlados de la API | `backend/logs/app.log` (rotativo, 5 × 5 MB) y consola |
| Fallos de tareas programadas | Tabla `job_runs` (estado, error y traza) → pantalla **Automatizaciones** |
| Fallos de consultas a fuentes externas | Tabla `source_queries` → pantalla **Fuentes** |
| Celdas del rastreo con error | `exploration_cells.last_error` → pantalla **Rastreo** (se pueden reintentar) |
| Estado de cada fuente | `data_sources.status` / `last_check_result` (comprobación cada 6 h) |

## Errores encontrados y corregidos durante el desarrollo

| Fecha | Componente | Síntoma | Causa | Corrección |
|---|---|---|---|---|
| 10/12/2026 | PostGIS | Error de símbolo al crear la extensión | PostgreSQL 16 desactualizado frente a PostGIS 3.4.2 | Actualización a PostgreSQL 16.16 |
| 10/12/2026 | Importación | `ModuleNotFoundError: app` al lanzar scripts | Ruta de Python | Ejecutar desde `backend/` (`PYTHONPATH=.`) |
| 10/12/2026 | Celery | Las tareas no se ejecutaban | El worker escuchaba la cola `celery` y las tareas van a `default`/`crawl` | Worker con `-Q default,crawl` (documentado) |
| 10/12/2026 | API `/dashboard` | Error 500 «GROUP BY expression expected» | `group_by(1)` en SQLAlchemy 2.1 | Agrupación por expresión `date_trunc('day', …)` |
| 10/12/2026 | Territorio | Municipios forales aparecían como «disponibles» | Sin estado propio | Nuevo estado `foral_pendiente` (524 municipios) |
| 10/12/2026 | Rastreo | La vista de Lugo mostraba 27 de 52 anillos | Límite de 2.000 celdas en el endpoint | Límite ampliado a 20.000 |
| 10/12/2026 | Frontend | TypeScript 7 instalado por defecto | Incompatibilidad con Next 16 | Fijado TypeScript 5 |
| 10/12/2026 | Frontend | «Cannot apply unknown utility class» | Tailwind v4 exige `@utility` para clases propias | Clases convertidas a `@utility` |
| 10/12/2026 | Mapa | Estilo no cargaba | Expresión `zoom` anidada dentro de `case` (no permitido en MapLibre) | Reestructurada; añadida prueba con el validador oficial (`npm run test:styles`) |
| 10/12/2026 | Mapa | Mapa en blanco (altura 0) | MapLibre aplica `position:relative` al contenedor | Contenedor envuelto en un `div` absoluto |
| 10/12/2026 | Catastro OVC | La lista de inmuebles no traía uso ni superficie | El bloque `debi` de Consulta_DNPRC no se leía | Se leen uso, superficie, coeficiente y año (verificado: 22 inmuebles, 2.344 m² = superficie INSPIRE) |
| 10/12/2026 | CartoCiudad | Referencias forales tratadas como RC del Catastro común | Formato distinto (p. ej. Álava, 11 dígitos) | Se separan en `foral_ref` |
| 10/12/2026 | Fuentes | BOE marcado como «degradado» (HTTP 400) | La API exige cabecera `Accept` y el sumario del día puede no existir aún | Cabecera añadida y búsqueda en días anteriores |
| 10/12/2026 | Instalación | En una base de datos nueva no se importaban municipios ni se activaban León y Lugo | Paso manual no automatizado | Importación automática en el primer arranque + activación de las zonas iniciales |
| 10/12/2026 | Mapa | Un fallo puntual de teselas del Catastro mostraba «No se pudo cargar la vista» con la URL desbordando | La comprobación de error de estilo coincidía con `STYLES=` en la URL de la tesela | Los fallos de teselas se distinguen por su fuente y muestran un aviso breve y descartable |

## Incidencias externas conocidas

- **Catastro** (OVC e INSPIRE): cortes de conexión intermitentes desde IP de nube. Ver
  `LIMITACIONES.md`, punto 1.
- **CartoCiudad / IGN MDT**: algún «Connection reset» puntual desde el entorno de
  desarrollo; se recuperan solos en la siguiente consulta.
