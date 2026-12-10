# Fixtures de pruebas

Todos los ficheros de esta carpeta son **respuestas reales** de servicios oficiales,
capturadas el 10/12/2026 desde el propio conector de la aplicación. `MANIFEST.json`
registra para cada uno la URL exacta consultada, el código HTTP, el tipo de contenido
y la fecha/hora de captura. No hay datos inventados ni editados a mano.

| Fichero | Servicio |
|---|---|
| `ovc_rccoor_cervantes2_leon.json` | Catastro OVC – Consulta_RCCOOR (coordenadas → RC) |
| `ovc_rccoor_error16_calle.json` | Catastro OVC – respuesta de error 16 (punto sin parcela, en la calle) |
| `ovc_dnprc_9396307TN8199N.json` | Catastro OVC – Consulta_DNPRC (lista de 22 inmuebles) |
| `wfs_cp_9396307TN8199N.gml` | Catastro INSPIRE WFS – CadastralParcel |
| `wfs_bu_9396307TN8199N.gml` | Catastro INSPIRE WFS – Building |
| `ign_au_lugo.geojson` | IGN API Features – unidades administrativas (Lugo) |
| `cartociudad_candidates_calle_ancha_leon.json` | CartoCiudad – candidatos de geocodificación |

Los datos son públicos y no contienen datos personales (el Catastro no publica la
titularidad en estos servicios).
