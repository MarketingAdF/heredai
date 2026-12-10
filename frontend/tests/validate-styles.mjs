// Valida con el validador oficial de MapLibre cada vista base combinada con las capas propias.
// Uso: npm run test:styles   (compila lib/ a .test-build y valida)
import { createRequire } from "node:module";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";

const require = createRequire(import.meta.url);
const { BASE_STYLES } = require("../.test-build/mapStyles.js");
const { mergeStyle, DEFAULT_VISIBILITY } = require("../.test-build/overlays.js");
const { recolorStyle } = require("../.test-build/brandMap.js");

const empty = { type: "FeatureCollection", features: [] };
const allOn = Object.fromEntries(Object.keys(DEFAULT_VISIBILITY).map((k) => [k, true]));
let failures = 0;
for (const s of BASE_STYLES) {
  let base = s.style;
  if (typeof base === "string") {
    // Para estilos remotos se valida la combinación con un estilo base mínimo (las capas remotas las valida su proveedor).
    base = { version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: {}, layers: [] };
  }
  for (const visibility of [DEFAULT_VISIBILITY, allOn]) {
    const merged = mergeStyle(base, { visibility, selectedParcelId: null, selectedGeo: empty, casesData: empty, dark: !!s.dark });
    const errors = validateStyleMin(merged);
    if (errors.length) {
      failures += errors.length;
      console.error(`✗ ${s.id}:`, errors.map((e) => e.message).join("\n   "));
    }
  }
  console.log(`✓ ${s.id}`);
}
// Recoloreado de marca sobre los estilos reales de cada proveedor (si hay red).
for (const s of BASE_STYLES.filter((x) => x.tone)) {
  let remote;
  try {
    const r = await fetch(s.style, { signal: AbortSignal.timeout(20000) });
    remote = await r.json();
  } catch (e) {
    console.log(`· ${s.id}: sin red para descargar el estilo, recoloreado no comprobado (${e.message})`);
    continue;
  }
  const errors = validateStyleMin(recolorStyle(remote, s.tone));
  if (errors.length) {
    failures += errors.length;
    console.error(`✗ ${s.id} recoloreado:`, errors.slice(0, 5).map((e) => e.message).join("\n   "));
  } else console.log(`✓ ${s.id} recoloreado (${remote.layers.length} capas)`);
}
process.exit(failures ? 1 : 0);
