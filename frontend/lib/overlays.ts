import type { Map as MLMap, StyleSpecification, LayerSpecification, SourceSpecification, FilterSpecification } from "maplibre-gl";
import { OVERLAY_FONT, TERRAIN_DEM } from "./mapStyles";

/**
 * Capas propias superpuestas. Viven separadas del estilo base: al cambiar de vista se
 * reinyectan mediante `transformStyle`, conservando visibilidad, selección y filtros.
 */

export const PREFIX = "ii-";
export const STAR_IMAGE = "ii-star";

/** Estrella de «oportunidad top» dibujada en un lienzo: setStyle borra las imágenes, así que se añade
 *  cada vez que MapLibre la pide (evento styleimagemissing). */
export function addStarImage(map: MLMap) {
  if (map.hasImage(STAR_IMAGE)) return;
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return;
  const star = (r1: number, r2: number) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? r2 : r1;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(size / 2 + r * Math.cos(a), size / 2 + 2 + r * Math.sin(a));
    }
    g.closePath();
  };
  star(30, 13);
  g.fillStyle = "#4a261c";
  g.fill();
  star(23, 10);
  g.fillStyle = "#e0b04a";
  g.fill();
  map.addImage(STAR_IMAGE, { width: size, height: size, data: new Uint8Array(g.getImageData(0, 0, size, size).data.buffer) }, { pixelRatio: 2 });
}

export type OverlayKey =
  | "municipalities"
  | "cells"
  | "parcels"
  | "candidates"
  | "abandonment"
  | "cases"
  | "verified_owner"
  | "succession"
  | "contacted"
  | "opportunity"
  | "top"
  | "buildings3d";

export const OVERLAYS: { key: OverlayKey; label: string; hint: string; group: "territorio" | "catastro" | "crm" | "vista" }[] = [
  { key: "municipalities", label: "Cobertura municipal", hint: "Municipios activos; el resto aparece al acercarte (zoom 9)", group: "territorio" },
  { key: "cells", label: "Sectores de rastreo", hint: "Anillos y sectores (desde zoom 10)", group: "territorio" },
  { key: "parcels", label: "Parcelas analizadas", hint: "Parcelas consultadas en Catastro (desde zoom 12)", group: "catastro" },
  { key: "candidates", label: "Viviendas candidatas", hint: "Parcelas residenciales pendientes de revisión o con indicios", group: "catastro" },
  { key: "abandonment", label: "Índice de desuso", hint: "Viviendas coloreadas por nivel de indicios de desuso", group: "catastro" },
  { key: "cases", label: "Viviendas investigadas", hint: "Expedientes del CRM", group: "crm" },
  { key: "verified_owner", label: "Titulares verificados", hint: "Titularidad verificada documentalmente", group: "crm" },
  { key: "succession", label: "Posibles sucesiones", hint: "Situación hereditaria documentada o en estudio", group: "crm" },
  { key: "contacted", label: "Contactos iniciados", hint: "Expedientes en fase de contacto", group: "crm" },
  { key: "opportunity", label: "Oportunidades comerciales", hint: "Interés comercial alto o negociación abierta", group: "crm" },
  { key: "top", label: "★ Oportunidades top", hint: "Mejor ubicación, tamaño y valor (índice comercial 65 o más)", group: "crm" },
  { key: "buildings3d", label: "Edificios 3D", hint: "Volúmenes de OpenStreetMap (inclina el mapa)", group: "vista" },
];

export const DEFAULT_VISIBILITY: Record<OverlayKey, boolean> = {
  municipalities: true,
  cells: true,
  parcels: true,
  candidates: false,
  abandonment: true,
  cases: true,
  verified_owner: false,
  succession: false,
  contacted: false,
  opportunity: false,
  top: true,
  buildings3d: false,
};

export const LEVEL_COLORS: Record<string, string> = {
  sin_indicios: "#b9b4a0",
  indicios_bajos: "#dcae5f",
  indicios_medios: "#c0602f",
  indicios_altos: "#7a1f16",
  pendiente_revision: "#7d7f5a",
};

export const LEVEL_LABELS: Record<string, string> = {
  sin_indicios: "Sin indicios",
  indicios_bajos: "Indicios bajos",
  indicios_medios: "Indicios medios",
  indicios_altos: "Indicios altos",
  pendiente_revision: "Pendiente de revisión",
};

export const COVERAGE_COLORS: Record<string, string> = {
  available: "#dedbd0",
  foral_pendiente: "#c9b98f",
  pending: "#bab5a0",
  processing: "#c0602f",
  processed: "#6f7a3e",
  with_opportunities: "#4a261c",
};

export const COVERAGE_LABELS: Record<string, string> = {
  available: "Cartografía disponible · sin activar",
  foral_pendiente: "Catastro foral · conector pendiente",
  pending: "Activo · pendiente de procesar",
  processing: "En procesamiento",
  processed: "Procesado",
  with_opportunities: "Con oportunidades",
};

export const CELL_COLORS: Record<string, string> = {
  pending: "#bab5a0",
  processing: "#c0602f",
  done: "#6f7a3e",
  error: "#b3261e",
  skipped: "#dedbd0",
};

function levelColorExpr(): unknown[] {
  const e: unknown[] = ["match", ["coalesce", ["get", "level"], "none"]];
  for (const [k, v] of Object.entries(LEVEL_COLORS)) e.push(k, v);
  e.push("#8a8670");
  return e;
}

function coverageColorExpr(): unknown[] {
  const e: unknown[] = ["match", ["get", "coverage_status"]];
  for (const [k, v] of Object.entries(COVERAGE_COLORS)) if (k !== "with_opportunities") e.push(k, v);
  e.push("#dedbd0");
  return ["case", [">", ["coalesce", ["get", "cases"], 0], 0], COVERAGE_COLORS.with_opportunities, e];
}

function cellColorExpr(): unknown[] {
  const e: unknown[] = ["match", ["get", "status"]];
  for (const [k, v] of Object.entries(CELL_COLORS)) e.push(k, v);
  e.push("#bab5a0");
  return e;
}

export type OverlayState = {
  visibility: Record<OverlayKey, boolean>;
  selectedParcelId: string | null;
  selectedGeo: GeoJSON.FeatureCollection;
  casesData: GeoJSON.FeatureCollection;
  dark: boolean;
};

const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function origin() {
  return typeof window !== "undefined" ? window.location.origin : "";
}

export function overlaySources(state: OverlayState): Record<string, SourceSpecification> {
  const o = origin();
  return {
    [`${PREFIX}municipalities`]: { type: "vector", tiles: [`${o}/api/tiles/municipalities/{z}/{x}/{y}.pbf`], minzoom: 0, maxzoom: 12, attribution: "Límites municipales © IGN (CC BY 4.0)" },
    [`${PREFIX}cells`]: { type: "vector", tiles: [`${o}/api/tiles/cells/{z}/{x}/{y}.pbf`], minzoom: 10, maxzoom: 16 },
    [`${PREFIX}parcels`]: { type: "vector", tiles: [`${o}/api/tiles/parcels/{z}/{x}/{y}.pbf`], minzoom: 12, maxzoom: 18, attribution: "Parcelas © Dirección General del Catastro" },
    [`${PREFIX}cases`]: { type: "geojson", data: state.casesData, cluster: true, clusterRadius: 48, clusterMaxZoom: 15 },
    [`${PREFIX}selected`]: { type: "geojson", data: state.selectedGeo },
    [`${PREFIX}osm`]: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    [`${PREFIX}dem`]: { type: "raster-dem", tiles: [TERRAIN_DEM], encoding: "terrarium", tileSize: 256, maxzoom: 14 },
  };
}

export function overlayLayers(state: OverlayState): LayerSpecification[] {
  const v = state.visibility;
  const vis = (on: boolean) => ({ visibility: on ? ("visible" as const) : ("none" as const) });
  const halo = state.dark ? "#0f172a" : "#ffffff";
  const text = state.dark ? "#e2e8f0" : "#0f172a";
  const caseFilter = (flag: string): FilterSpecification => ["all", ["!", ["has", "point_count"]], ["==", ["get", flag], true]];
  const anyCrm = v.cases || v.verified_owner || v.succession || v.contacted || v.opportunity || v.top;

  const layers: LayerSpecification[] = [
    // Territorio
    {
      id: `${PREFIX}mun-fill`, type: "fill", source: `${PREFIX}municipalities`, "source-layer": "municipalities",
      layout: vis(v.municipalities),
      paint: { "fill-color": coverageColorExpr() as never, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["==", ["get", "coverage_status"], "available"], 0.08, 0.55], 10, 0.12, 13, 0.0] },
    },
    {
      id: `${PREFIX}mun-line`, type: "line", source: `${PREFIX}municipalities`, "source-layer": "municipalities",
      layout: vis(v.municipalities),
      paint: {
        "line-color": ["case", ["==", ["get", "research_active"], true], state.dark ? "#ddb8a6" : "#4a261c", state.dark ? "#6e6a57" : "#a39f8c"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["==", ["get", "research_active"], true], 2.4, 0.2], 9, ["case", ["==", ["get", "research_active"], true], 2.6, 0.8]],
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["==", ["get", "research_active"], true], 1, 0.25], 8, ["case", ["==", ["get", "research_active"], true], 1, 0.7]],
      },
    },
    {
      id: `${PREFIX}mun-label`, type: "symbol", source: `${PREFIX}municipalities`, "source-layer": "municipalities", minzoom: 8, maxzoom: 13,
      layout: { ...vis(v.municipalities), "text-field": ["get", "name"], "text-font": OVERLAY_FONT, "text-size": 12, "symbol-placement": "point" },
      paint: { "text-color": text, "text-halo-color": halo, "text-halo-width": 1.4 },
    },
    {
      id: `${PREFIX}cells-fill`, type: "fill", source: `${PREFIX}cells`, "source-layer": "cells", minzoom: 10,
      layout: vis(v.cells),
      paint: { "fill-color": cellColorExpr() as never, "fill-opacity": ["case", ["==", ["get", "status"], "pending"], 0.05, 0.22] },
    },
    {
      id: `${PREFIX}cells-line`, type: "line", source: `${PREFIX}cells`, "source-layer": "cells", minzoom: 11,
      layout: vis(v.cells),
      paint: { "line-color": cellColorExpr() as never, "line-width": 0.6, "line-opacity": 0.6, "line-dasharray": [2, 2] },
    },
    // Catastro
    {
      id: `${PREFIX}parcels-fill`, type: "fill", source: `${PREFIX}parcels`, "source-layer": "parcels", minzoom: 15,
      filter: ["==", ["geometry-type"], "Polygon"],
      layout: vis(v.parcels || v.abandonment),
      paint: {
        "fill-color": v.abandonment ? (levelColorExpr() as never) : "#6e6a57",
        "fill-opacity": ["case", ["==", ["get", "status"], "discarded"], 0.06, 0.32],
      },
    },
    {
      id: `${PREFIX}parcels-line`, type: "line", source: `${PREFIX}parcels`, "source-layer": "parcels", minzoom: 15,
      filter: ["==", ["geometry-type"], "Polygon"],
      layout: vis(v.parcels || v.abandonment),
      paint: { "line-color": state.dark ? "#edebe4" : "#45432f", "line-width": 0.7, "line-opacity": 0.7 },
    },
    {
      id: `${PREFIX}parcels-point`, type: "circle", source: `${PREFIX}parcels`, "source-layer": "parcels", minzoom: 12,
      filter: ["==", ["geometry-type"], "Point"],
      layout: vis(v.parcels || v.abandonment),
      paint: {
        "circle-color": v.abandonment ? (levelColorExpr() as never) : "#6e6a57",
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 2.5, 16, 6],
        "circle-stroke-color": halo, "circle-stroke-width": 1,
      },
    },
    {
      id: `${PREFIX}candidates`, type: "circle", source: `${PREFIX}parcels`, "source-layer": "parcels", minzoom: 12,
      filter: ["all", ["==", ["get", "residential"], true], ["match", ["coalesce", ["get", "level"], "none"], ["indicios_medios", "indicios_altos", "pendiente_revision", "indicios_bajos"], true, false]],
      layout: vis(v.candidates),
      paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 6, 17, 14], "circle-stroke-color": "#c0602f", "circle-stroke-width": 2 },
    },
    // Vista 3D (OSM)
    {
      id: `${PREFIX}buildings3d`, type: "fill-extrusion", source: `${PREFIX}osm`, "source-layer": "building", minzoom: 14,
      layout: vis(v.buildings3d),
      paint: {
        "fill-extrusion-color": state.dark ? "#2d2d21" : "#ddd8cb",
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.85,
      },
    },
    // Selección
    {
      id: `${PREFIX}sel-fill`, type: "fill", source: `${PREFIX}selected`, filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": state.dark ? "#edebe4" : "#4a261c", "fill-opacity": 0.2 },
    },
    {
      id: `${PREFIX}sel-line`, type: "line", source: `${PREFIX}selected`, filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "line-color": state.dark ? "#f6f4ee" : "#4a261c", "line-width": 3 },
    },
    {
      id: `${PREFIX}sel-point`, type: "circle", source: `${PREFIX}selected`, filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-color": "#4a261c", "circle-radius": 8, "circle-stroke-color": "#f6f4ee", "circle-stroke-width": 3 },
    },
    // CRM
    {
      id: `${PREFIX}cases-cluster`, type: "circle", source: `${PREFIX}cases`, filter: ["has", "point_count"],
      layout: vis(anyCrm),
      paint: {
        "circle-color": "#4a261c",
        "circle-opacity": 0.85,
        "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 50, 24, 200, 30],
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 2,
      },
    },
    {
      id: `${PREFIX}cases-cluster-count`, type: "symbol", source: `${PREFIX}cases`, filter: ["has", "point_count"],
      layout: { ...vis(anyCrm), "text-field": ["get", "point_count_abbreviated"], "text-font": OVERLAY_FONT, "text-size": 12 },
      paint: { "text-color": "#ffffff" },
    },
    {
      id: `${PREFIX}cases-point`, type: "circle", source: `${PREFIX}cases`, filter: ["!", ["has", "point_count"]],
      layout: vis(v.cases),
      paint: {
        "circle-color": ["coalesce", ["get", "color"], "#4a261c"],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 5, 16, 9],
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 2,
      },
    },
    ...(
      [
        ["verified_owner", "#10b981"],
        ["succession", "#a855f7"],
        ["contacted", "#0ea5e9"],
        ["opportunity", "#ec4899"],
      ] as const
    ).map(
      ([flag, color], i): LayerSpecification => ({
        id: `${PREFIX}flag-${flag}`, type: "circle", source: `${PREFIX}cases`, filter: caseFilter(flag),
        layout: vis(v[flag]),
        paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 9 + i * 3, 16, 13 + i * 3], "circle-stroke-color": color, "circle-stroke-width": 2.5 },
      }),
    ),
    {
      id: `${PREFIX}top-star`, type: "symbol", source: `${PREFIX}cases`, filter: caseFilter("top"),
      layout: { ...vis(v.top), "icon-image": STAR_IMAGE, "icon-size": ["interpolate", ["linear"], ["zoom"], 8, 0.55, 16, 0.85], "icon-allow-overlap": true, "icon-offset": [0, -22], "symbol-sort-key": 0 },
    },
    {
      id: `${PREFIX}cases-label`, type: "symbol", source: `${PREFIX}cases`, filter: ["!", ["has", "point_count"]], minzoom: 14,
      layout: { ...vis(v.cases), "text-field": ["get", "code"], "text-font": OVERLAY_FONT, "text-size": 11, "text-offset": [0, 1.4], "text-anchor": "top" },
      paint: { "text-color": text, "text-halo-color": halo, "text-halo-width": 1.4 },
    },
  ];
  return layers;
}

/** Fusiona las capas propias con un estilo base (usado por setStyle({transformStyle})). */
export function mergeStyle(base: StyleSpecification, state: OverlayState): StyleSpecification {
  const sources = { ...base.sources };
  for (const [k, s] of Object.entries(overlaySources(state))) sources[k] = s;
  const layers = base.layers.filter((l) => !l.id.startsWith(PREFIX)).concat(overlayLayers(state));
  return { ...base, glyphs: base.glyphs ?? "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources, layers };
}

/** Aplica visibilidad y pintura dependientes del estado sin recargar el estilo. */
export function syncOverlays(map: MLMap, state: OverlayState) {
  const desired = overlayLayers(state);
  for (const l of desired) {
    if (!map.getLayer(l.id)) continue;
    const layout = (l as { layout?: Record<string, unknown> }).layout ?? {};
    if ("visibility" in layout) map.setLayoutProperty(l.id, "visibility", layout.visibility as string);
    if (l.id === `${PREFIX}parcels-fill`) map.setPaintProperty(l.id, "fill-color", (l.paint as Record<string, unknown>)["fill-color"] as never);
    if (l.id === `${PREFIX}parcels-point`) map.setPaintProperty(l.id, "circle-color", (l.paint as Record<string, unknown>)["circle-color"] as never);
  }
}

export const INTERACTIVE_LAYERS = [`${PREFIX}top-star`, `${PREFIX}cases-point`, `${PREFIX}cases-cluster`, `${PREFIX}parcels-fill`, `${PREFIX}parcels-point`];
export { EMPTY_FC };
