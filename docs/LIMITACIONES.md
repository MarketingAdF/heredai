# Limitaciones conocidas (v1)

1. **Acceso al Catastro desde el entorno de desarrollo en la nube.** Los servicios del
   Catastro (OVC e INSPIRE) respondieron de forma intermitente: unas peticiones funcionan y
   otras se cortan sin respuesta («Server disconnected»), probablemente por el cortafuegos del
   Catastro ante IP de proveedores en la nube. La aplicación lo gestiona así:
   - reintentos con espera y ritmo mínimo de 1 s entre peticiones;
   - si una celda falla, queda en error y se reintenta en la siguiente ejecución;
   - en el mapa, si el backend no llega, el navegador del usuario consulta directamente el
     servicio JSON oficial (permite CORS) y envía la respuesta original al backend
     (`/api/catastro/relay`).
   **No** se ha intentado eludir el bloqueo (ni rotación de identidades ni proxies).
   Recomendación: desplegar en un servidor en España y, si persiste, contactar con la
   Dirección General del Catastro para comunicar el uso.

2. **Rastreo iniciado, no completado.** León: 1 de 511 celdas procesada en pruebas reales
   (26 parcelas, 21 residenciales, 0 candidatos con indicios). Lugo: plan de 3.873 celdas
   generado, pendiente. El rastreo diario avanza 20 celdas por municipio y noche
   (configurable); la estimación inicial es de ≈ 2 h de proceso para León.

3. **Importación ATOM** implementada, pero no se pudo completar desde el entorno de
   desarrollo por el bloqueo del punto 1.

4. **Catastros forales** (País Vasco y Navarra, 524 municipios): pendientes de conector. Se
   muestran como «Foral – pendiente» y el rastreo los omite con ese motivo.

5. **Índice de desuso** basado, sin IA ni visitas, solo en el estado de conservación
   catastral y la antigüedad. El Catastro marca muy pocos edificios como «declined/ruin», por
   lo que la mayoría de parcelas quedan en «sin indicios» o «pendiente de revisión» hasta que
   haya análisis de imagen o visita. Es intencionado: la plataforma no declara una vivienda en desuso a
   partir de datos exteriores.

6. **IA y búsqueda web** implementadas pero sin probar contra los servicios reales: no hay
   claves configuradas ni presupuesto autorizado (no se generan costes sin autorización).

7. **BOE**: solo se comprueba la disponibilidad de la API; la revisión de edictos es una
   tarea manual guiada (no se analizan automáticamente los anuncios).

8. **Docker Compose** validado sintácticamente, no construido en el entorno de desarrollo
   (sin servicio Docker). La instalación manual sí se ha probado de principio a fin.

9. **Precios del modelo de IA** guardados en `backend/app/services/ai.py` para estimar
   costes; revísalos si Anthropic los cambia.
