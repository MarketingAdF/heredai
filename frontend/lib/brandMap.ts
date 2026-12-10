import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

/**
 * Recolorea los mapas base vectoriales (OpenFreeMap y mapa base del IGN) con la paleta de Heredai.
 * Solo cambia colores: geometrías, anchos, textos y visibilidad quedan como los define cada proveedor.
 * Las vistas de imagen (satélite, híbrido, terreno, catastral) no se recolorean.
 */
export type MapTone = "claro" | "oscuro";

type Role =
  | "bg" | "water" | "waterline" | "green" | "landuse" | "building" | "outline"
  | "motorway" | "major" | "minor" | "path" | "casing" | "rail" | "boundary";

const PALETTE: Record<MapTone, Record<Role, string> & { text: string; textStrong: string; textWater: string; halo: string }> = {
  claro: {
    bg: "#eeebe3",
    water: "#c9d0cb",
    waterline: "#b6c0ba",
    green: "#dcdbc6",
    landuse: "#e7e3d9",
    building: "#ddd8cb",
    outline: "#cfc9ba",
    motorway: "#e8d3c8",
    major: "#f8f3e8",
    minor: "#ffffff",
    path: "#d3cdbd",
    casing: "#d4cdbc",
    rail: "#b8b3a3",
    boundary: "#a39f8c",
    text: "#57543f",
    textStrong: "#2a2a1c",
    textWater: "#6b7a73",
    halo: "#f6f4ee",
  },
  oscuro: {
    bg: "#1f1f15",
    water: "#1a201e",
    waterline: "#26302b",
    green: "#26271b",
    landuse: "#23231a",
    building: "#2d2d21",
    outline: "#36362a",
    motorway: "#4d3329",
    major: "#45432f",
    minor: "#3a3928",
    path: "#34332a",
    casing: "#18180f",
    rail: "#4b4a36",
    boundary: "#6e6a57",
    text: "#bab5a0",
    textStrong: "#edebe4",
    textWater: "#7d8f86",
    halo: "#1f1f15",
  },
};

const has = (s: string, re: RegExp) => re.test(s);

function roleOf(layer: LayerSpecification): Role | null {
  if (layer.type === "background") return "bg";
  const sl = ("source-layer" in layer && layer["source-layer"]) ? String(layer["source-layer"]).toLowerCase() : "";
  const id = layer.id.toLowerCase();
  const key = `${sl} ${id}`;

  if (has(key, /water|lamina_agua|hidrografia|embalse|\bmar\b|costa/)) return layer.type === "line" ? "waterline" : "water";
  if (has(key, /building|construccion|edificio|edificacion/)) return layer.type === "line" ? "outline" : "building";
  if (has(key, /boundary|limite|division_administrativa/)) return "boundary";
  if (has(key, /rail|ferrocarril|tranvia|metro|transit/)) return layer.type === "line" ? "rail" : "landuse";
  if (has(key, /transportation|aeroway|via_|carretera|autopista|autovia|camino|calle|ruta|vial/)) {
    if (layer.type !== "line") return "landuse";
    if (has(id, /casing|borde|contorno|outline/)) return "casing";
    if (has(key, /motorway|autopista|autovia/)) return "motorway";
    if (has(key, /trunk|primary|secondary|nacional|general|1er_nivel|2do_nivel|major/)) return "major";
    if (has(key, /path|track|camino|sendero|pedestrian|footway|cycleway|senda/)) return "path";
    return "minor";
  }
  if (has(key, /landcover|park|cubierta_vegetal|vegetacion|bosque|parque|zona_verde|wood|grass|forest|cultivo/)) return "green";
  if (has(key, /landuse|zona_|uso_suelo|dotacional|industrial|manzana|instalacion|poblacion|aerodromo|aerodrome/)) return "landuse";
  return null;
}

function recolorLayer(layer: LayerSpecification, tone: MapTone): LayerSpecification {
  const p = PALETTE[tone];
  const paint = { ...(("paint" in layer && layer.paint) || {}) } as Record<string, unknown>;

  if (layer.type === "symbol") {
    const layout = ("layout" in layer && layer.layout) || {};
    if (!("text-field" in layout)) return layer;
    const id = layer.id.toLowerCase();
    const sl = ("source-layer" in layer && layer["source-layer"]) ? String(layer["source-layer"]).toLowerCase() : "";
    const strong = /place|poblacion|city|town|capital|municipio/.test(`${sl} ${id}`);
    paint["text-color"] = /water|hidrografia|mar/.test(`${sl} ${id}`) ? p.textWater : strong ? p.textStrong : p.text;
    paint["text-halo-color"] = p.halo;
    return { ...layer, paint } as LayerSpecification;
  }

  const role = roleOf(layer);
  if (!role) return layer;
  const color = p[role];
  switch (layer.type) {
    case "background":
      paint["background-color"] = color;
      break;
    case "fill":
      if ("fill-pattern" in paint) return layer; // texturas del proveedor: se respetan
      paint["fill-color"] = color;
      if ("fill-outline-color" in paint) paint["fill-outline-color"] = role === "building" ? p.outline : color;
      break;
    case "fill-extrusion":
      paint["fill-extrusion-color"] = color;
      break;
    case "line":
      if ("line-pattern" in paint) return layer;
      paint["line-color"] = color;
      break;
    default:
      return layer;
  }
  return { ...layer, paint } as LayerSpecification;
}

export function recolorStyle(style: StyleSpecification, tone: MapTone): StyleSpecification {
  return { ...style, layers: style.layers.map((l) => recolorLayer(l, tone)) };
}
