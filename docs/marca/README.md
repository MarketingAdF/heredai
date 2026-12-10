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
| Vinho (granate) | `#4A261C` | Botón principal, favicon; sus tonos más claros, en bordes de foco y enlaces |
| Areia | `#EDEBE4` | Fondo de trabajo, texto sobre verde |
| Bege | `#BAB5A0` | Texto secundario sobre verde |
| Verde | `#353524` | Barra lateral, acceso, botones secundarios, gráficos |
| Preto | `#000000` | Reservado |

Nota: en la imagen de marca el código escrito bajo «Vinho» era `#A95332`, pero el color correcto
es el granate de la muestra, `#4A261C` (confirmado el 10/12/2026).

Los grises de la interfaz (`slate-*` en Tailwind) se han redefinido en `frontend/app/globals.css`
como neutros cálidos derivados de la paleta. El mapa conserva sus colores de datos (selección
azul, parcelas en morado) para que se distingan sobre satélite y cartografía catastral.

## Variantes de color principal

La interfaz usa dos papeles de color, `principal` (barra lateral, acceso, botón secundario,
gráficos y selección) y `acento` (botón principal). Hay dos variantes, seleccionables en
**Ajustes › Apariencia** y guardadas por navegador (`localStorage`, clave `heredai.tema`):

| Variante | Principal | Acento |
|---|---|---|
| Verde (por defecto) | Verde `#353524` | Vinho `#4A261C` |
| Granate (en prueba) | Vinho `#4A261C` | Verde `#353524` |

Definidas en `frontend/app/globals.css` (`:root[data-tema="granate"]`) y `frontend/lib/theme.ts`.
