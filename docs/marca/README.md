# Identidad de Heredai

Archivos de marca usados en la aplicación.

| Archivo | Uso |
|---|---|
| `heredai-logo.svg` | Símbolo + palabra. Toma el color del texto (`currentColor`). |
| `heredai-mark.svg` | Solo el símbolo de la casa (favicon, marcas de agua). |

El símbolo está reconstruido con geometría exacta; la palabra «Heredai» está vectorizada a partir
de la imagen de marca recibida el 10/12/2026. Cuando haya un SVG original del diseñador, sustituir
ambos archivos y `frontend/components/Logo.tsx`.

## Paleta

| Nombre | Hex | Uso en la aplicación |
|---|---|---|
| Vinho | `#4A261C` | Botón principal, favicon |
| Vinho claro | `#A95332` | Acentos y bordes de foco |
| Areia | `#EDEBE4` | Fondo de trabajo, texto sobre verde |
| Bege | `#BAB5A0` | Texto secundario sobre verde |
| Verde | `#353524` | Barra lateral, acceso, botones secundarios, gráficos |
| Preto | `#000000` | Reservado |

Nota: en la imagen de marca la muestra «Vinho» es granate oscuro (≈ `#4A261C`) pero el código
escrito es `#A95332` (teja). Se usa el granate como color principal y el teja como acento hasta
que se confirme.

Los grises de la interfaz (`slate-*` en Tailwind) se han redefinido en `frontend/app/globals.css`
como neutros cálidos derivados de la paleta. El mapa conserva sus colores de datos (selección
azul, parcelas en morado) para que se distingan sobre satélite y cartografía catastral.
