# Matriz de fuentes

Estado comprobado desde la propia aplicación (pantalla **Fuentes** → «Comprobar ahora»,
o `POST /api/sources/check`) el **10/12/2026**. La columna «Estado» refleja lo que
respondió cada servicio ese día desde el entorno de desarrollo en la nube; en un
servidor propio en España puede ser distinto (ver «Limitaciones»).

Regla general: solo se usan fuentes públicas o vías legítimas. Los datos protegidos
(titulares, NIF, domicilios, defunciones) **no se obtienen de forma automática**: se
generan tareas para que una persona los solicite por el cauce oficial y aporte el documento.

## Fuentes públicas integradas (automáticas)

| Fuente | Datos que aporta | Coste | Acceso / API | Automatización | Restricciones | Actualización | Dificultad | Estado 10/12/2026 |
|---|---|---|---|---|---|---|---|---|
| **Catastro – Servicios OVC** (JSON) | RC por coordenadas, dirección, inmuebles de la parcela con uso, superficie, coeficiente y año | Gratuito | `ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero` – Consulta_RCCOOR, Consulta_DNPRC, Consulta_CPMRC | Sí, con 1 s mínimo entre peticiones | **Sin titulares** (datos protegidos). El cortafuegos del Catastro corta conexiones desde algunas IP de nube | Continua | Media | Intermitente: responde y corta conexiones alternativamente |
| **Catastro – INSPIRE WFS** (GML) | Geometría de parcela, superficie, edificios: estado de conservación (`functional/declined/ruin`), año, uso, nº viviendas | Gratuito | `ovc.catastro.meh.es/INSPIRE/wfsCP.aspx`, `wfsBU.aspx` (consultas almacenadas GetParcel, GetBuildingByParcel, recuadro) | Sí, por celda del rastreo | Recuadro máximo limitado; no cubre País Vasco ni Navarra | Continua | Media | Intermitente desde la nube |
| **Ministerio de Vivienda (MIVAU) – precios** (XLS y CSV) | Valor tasado medio €/m² por municipio (> 25.000 hab., tabla 35103500, por antigüedad y trimestre) y por provincia (VDP006); renta de alquiler mediana y superficie por municipio (Sistema Estatal de Referencia, VDP001) | Gratuito | `cdn.transportes.gob.es/estadistica/BoletinOnline2/35103500.xls`, `cdn.mivau.gob.es/portal-web-mivau/Datos_MIVAU/CSV/` | Sí: descarga semanal resumida en caché | Datos agregados, orientativos; no es una tasación | Trimestral (tasado) y anual (alquiler) | Baja | Funciona (11-12-2026) |
| **OpenStreetMap vía OpenFreeMap** (teselas vectoriales z14) | Tipo de calle de cada vivienda (avenida, calle de tránsito, peatonal, de barrio, callejón o vía de servicio), comercios y servicios a menos de 100 m y si hace esquina; alimenta el índice comercial y la estrella «oportunidad top» | Gratuito | `tiles.openfreemap.org/planet` (las mismas teselas del mapa), decodificadas en el servidor | Sí: al pulsar «Buscar titular y contacto», con «Recalcular oportunidades» y cada noche (04:30) para los expedientes sin datos o con más de 90 días; teselas en caché 30 días | Licencia ODbL (citar «© colaboradores de OpenStreetMap»). No mide el tráfico real: la categoría de la calle es una aproximación | Continua | Baja | Funciona (14-12-2026). Overpass API descartada: saturada (502) |
| **Catastro – INSPIRE ATOM** | Descarga completa de parcelas y edificios por municipio | Gratuito | `www.catastro.hacienda.gob.es/INSPIRE/...` (feeds ATOM) | Sí (mensual, automatización «Importación ATOM») | Ficheros grandes; no País Vasco ni Navarra | Semestral/mensual | Media | Bloqueado desde la nube durante las pruebas |
| **Catastro – Foto de fachada** (OVCFotoFachada) | Fotografía de fachada de la parcela | Gratuito | `ovc.catastro.meh.es/OVCServWeb/OVCWcfLibres/OVCFotoFachada.svc/RecuperarFotoFachadaGet?ReferenciaCatastral=RC` | No: solo bajo demanda, una vivienda cada vez desde el navegador (la autorización del Catastro excluye descargas masivas) | © Dirección General del Catastro; no se almacena | Variable | Baja | Responde de forma intermitente; si no hay foto se dice |
| **IGN – PNOA histórico** (WMS) | Ortofotos de cada año de vuelo 2004-2024 para comparar el tejado y el patio de una vivienda | Gratuito (CC BY 4.0) | `www.ign.es/wms/pnoa-historico` (capas `PNOA2004`…`PNOA2024`) | Solo bajo demanda desde el navegador al abrir una vivienda | Algunos años no tienen vuelo en cada zona | Por vuelo | Baja | Operativa |
| **Catastro – WMS** | Cartografía catastral (imagen) para la vista «Catastral» | Gratuito | `ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx` | Solo visualización (lo pide el navegador) | Solo imagen | Continua | Baja | Lo carga el navegador del usuario |
| **IGN – Unidades administrativas** | Límites oficiales de los 8.132 municipios | Gratuito (CC BY 4.0) | API Features / WFS INSPIRE del IGN | Sí (importación inicial y bajo demanda) | — | Anual | Baja | Operativa (8.132 municipios importados en 173 s) |
| **CartoCiudad** (IGN/CNIG) | Geocodificación de direcciones y portales, con RC asociada | Gratuito (CC BY 4.0) | `www.cartociudad.es/geocoder/api/geocoder` | Sí (buscador global) | Uso razonable | Continua | Baja | Operativa con cortes puntuales |
| **PNOA máxima actualidad** (IGN) | Ortofotos 15–25 cm (vistas Satélite e Híbrido; base del análisis de imagen) | Gratuito (CC BY 4.0) | TMS `tms-pnoa-ma.idee.es` y WMS `www.ign.es/wms-inspire/pnoa-ma` | Sí (teselas) | — | Por vuelo (1–3 años) | Baja | Operativa |
| **IGN – Mapa base vectorial y ráster** | Vistas Cartográfica, rótulos del Híbrido | Gratuito (CC BY 4.0) | `vt-mapabase.idee.es`, `tms-ign-base.idee.es` | Visualización | — | Continua | Baja | Operativa |
| **IGN – MDT / relieve** | Sombreado de relieve (vista Terreno) | Gratuito (CC BY 4.0) | WMTS `servicios.idee.es/wmts/mdt` | Visualización | — | Estable | Baja | Operativa con cortes puntuales |
| **OpenFreeMap** (datos OpenStreetMap) | Vistas Estándar, Minimalista y Oscuro; edificios 3D | Gratuito (ODbL, atribución) | `tiles.openfreemap.org` | Visualización | Uso razonable | Semanal | Baja | Operativa |
| **Mapzen/AWS Terrain Tiles** | Modelo de elevación para el 3D del terreno | Gratuito | `s3.amazonaws.com/elevation-tiles-prod/terrarium` | Visualización | — | Estable | Baja | Operativa |
| **BOE – API de datos abiertos** | Anuncios de declaración de heredero abintestato (persona fallecida sin herederos conocidos), herencias yacentes, investigación patrimonial (inmuebles sin dueño conocido) y subastas del Estado de bienes heredados. Incluye los de la Xunta de Galicia, que también publica en el BOE | Gratuito | `www.boe.es/datosabiertos/api/boe/sumario/AAAAMMDD` (cabecera `Accept` obligatoria) y `www.boe.es/diario_boe/xml.php?id=…` | Sí: automatización «Anuncios oficiales de herencias» (06:50), revisa hasta 3 años atrás sin repetir días | 1 petición/s. Solo se guardan los campos publicados para localizar el inmueble; nunca identificadores ni terceros | Diaria (L–S) | Media | Operativa (verificado: 6 anuncios en 45 días; ver Herencias) |

## Fuentes protegidas (siempre con intervención humana)

| Fuente | Datos | Coste | Vía | Automatización | Requisito |
|---|---|---|---|---|---|
| **Registro de la Propiedad – Nota simple** | Titulares, cargas, finca registral, IDUFIR/CRU | ≈ 9,02 € + IVA por finca | registradores.org (cuenta de usuario) | **No**: la app crea la tarea, la persona la solicita y adjunta el PDF | Expresar interés legítimo (arts. 221–222 LH) |
| **Registro Civil – Certificado de defunción** | Acreditación de fallecimiento | Gratuito | Sede electrónica del Ministerio de Justicia | No | Indicio documentado previo |
| **Registro de Actos de Última Voluntad** | Existencia de testamento y notario | Tasa 790 | Sede electrónica del Ministerio de Justicia | No | Certificado de defunción |
| **Catastro – datos protegidos** | Titular catastral | Gratuito | Sede del Catastro con certificado y causa legitimadora | No | Interés legítimo acreditado |
| **Documentación aportada** | Escrituras, declaraciones de herederos, etc. | — | La aportan los interesados | No | Consentimiento / interés legítimo |

## Servicios comerciales opcionales (desactivados por defecto)

| Servicio | Uso | Coste | Estado | Activación |
|---|---|---|---|---|
| **Claude (Anthropic)** | Análisis multimodal de ortofotos y fotos propias: describe indicios visibles; nunca concluye que una vivienda esté en desuso | Pago por uso (Opus 5.5: 4 $/20 $ por millón de tokens de entrada/salida) | No configurada | `ANTHROPIC_API_KEY` + presupuesto autorizado en **Costes** |
| **Brave Search API** | Búsqueda de canales profesionales/publicados de titulares ya acreditados documentalmente | Plan gratuito limitado / pago | No configurada | `BRAVE_SEARCH_API_KEY` + presupuesto; solo bajo petición con base legal |

## Catastros forales (pendiente)

Álava, Bizkaia, Gipuzkoa y Navarra (524 municipios) tienen catastro propio. En el mapa
aparecen como «Foral – pendiente». Cada diputación publica servicios distintos (p. ej.
Navarra: IDENA/SITNA; Bizkaia: Catastro de Bizkaia; Álava: GeoEuskadi/Álava; Gipuzkoa:
b5m). El conector se añadirá por separado sin cambiar el resto de la plataforma
(`municipalities.cadastre_regime` ya distingue el régimen).

## Fuentes estudiadas y pendientes

| Fuente | Para qué | Estado |
|---|---|---|
| OpenStreetMap (Overpass API) | Edificios etiquetados como abandonados o en ruinas, número de plantas | La conexión se corta desde el entorno de pruebas en la nube; pendiente de probar desde el servidor en España |
| INE – Censo 2021, viviendas vacías por consumo eléctrico | Porcentaje de viviendas vacías por municipio o sección censal, como dato de zona | El API Tempus solo ofrece tablas de 2011 para esta operación; la web del INE dio error de certificado TLS desde el entorno de pruebas (no se desactiva la verificación). Pendiente |
| Diario Oficial de Galicia | Herencias abintestato de la Xunta | Cubierto a través del BOE (la Xunta publica sus resoluciones en ambos) |
