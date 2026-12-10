import type { StyleSpecification } from "maplibre-gl";

/**
 * Vistas base del mapa. Todas proceden de servicios abiertos con licencia que permite su uso
 * (ver docs/FUENTES.md). No se usan teselas de Google ni de Apple.
 *
 *  - OpenFreeMap (datos OpenStreetMap, ODbL): https://openfreemap.org
 *  - IGN / CNIG (CC BY 4.0, "© Instituto Geográfico Nacional"): mapa base vectorial, PNOA, MDT
 *  - Dirección General del Catastro: WMS de cartografía catastral (uso con cita de la fuente)
 *  - Terrain Tiles (AWS Open Data, Mapzen/USGS/otras fuentes) para relieve 3D
 */

export const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const OVERLAY_FONT = ["Noto Sans Regular"];

const IGN_ATTR = '© <a href="https://www.ign.es" target="_blank">Instituto Geográfico Nacional</a> (CC BY 4.0)';
const PNOA_ATTR = 'PNOA © <a href="https://pnoa.ign.es" target="_blank">IGN / CNIG</a> (CC BY 4.0)';
const CATASTRO_ATTR = '© <a href="https://www.catastro.hacienda.gob.es" target="_blank">Dirección General del Catastro</a>';
const TERRAIN_ATTR = 'Relieve: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank">Terrain Tiles (AWS Open Data)</a>';

const PNOA_TILES = "https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{y}.jpeg";
const IGN_BASE_TILES = "https://tms-ign-base.idee.es/1.0.0/IGNBaseTodo/{z}/{x}/{y}.jpeg";
const IGN_LABELS_TILES = "https://tms-ign-base.idee.es/1.0.0/IGNBaseOrto/{z}/{x}/{y}.png";
const MDT_RELIEF =
  "https://servicios.idee.es/wmts/mdt?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=Relieve&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg";
export const TERRAIN_DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
export const CATASTRO_WMS =
  "https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Catastro&STYLES=&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE";

function rasterStyle(name: string, sources: StyleSpecification["sources"], layers: StyleSpecification["layers"]): StyleSpecification {
  return { version: 8, name, glyphs: GLYPHS, sources, layers };
}

const satellite = rasterStyle(
  "Satélite",
  { pnoa: { type: "raster", tiles: [PNOA_TILES], scheme: "tms", tileSize: 256, maxzoom: 19, attribution: PNOA_ATTR } },
  [
    { id: "bg", type: "background", paint: { "background-color": "#0b1220" } },
    { id: "pnoa", type: "raster", source: "pnoa" },
  ],
);

const hybrid = rasterStyle(
  "Híbrido",
  {
    pnoa: { type: "raster", tiles: [PNOA_TILES], scheme: "tms", tileSize: 256, maxzoom: 19, attribution: PNOA_ATTR },
    labels: { type: "raster", tiles: [IGN_LABELS_TILES], scheme: "tms", tileSize: 256, maxzoom: 17, attribution: IGN_ATTR },
  },
  [
    { id: "bg", type: "background", paint: { "background-color": "#0b1220" } },
    { id: "pnoa", type: "raster", source: "pnoa" },
    { id: "labels", type: "raster", source: "labels" },
  ],
);

const terrain = rasterStyle(
  "Terreno",
  {
    ignbase: { type: "raster", tiles: [IGN_BASE_TILES], scheme: "tms", tileSize: 256, maxzoom: 17, attribution: IGN_ATTR },
    relief: { type: "raster", tiles: [MDT_RELIEF], tileSize: 256, maxzoom: 15, attribution: IGN_ATTR },
    dem: { type: "raster-dem", tiles: [TERRAIN_DEM], encoding: "terrarium", tileSize: 256, maxzoom: 14, attribution: TERRAIN_ATTR },
  },
  [
    { id: "bg", type: "background", paint: { "background-color": "#f4f1ea" } },
    { id: "relief", type: "raster", source: "relief", paint: { "raster-opacity": 1 } },
    { id: "ignbase", type: "raster", source: "ignbase", paint: { "raster-opacity": 0.55 } },
    { id: "hillshade", type: "hillshade", source: "dem", paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#3b3b3b" } },
  ],
);

const cadastral = rasterStyle(
  "Catastral",
  {
    ignbase: { type: "raster", tiles: [IGN_BASE_TILES], scheme: "tms", tileSize: 256, maxzoom: 17, attribution: IGN_ATTR },
    catastro: { type: "raster", tiles: [CATASTRO_WMS], tileSize: 256, minzoom: 14, maxzoom: 20, attribution: CATASTRO_ATTR },
  },
  [
    { id: "bg", type: "background", paint: { "background-color": "#f7f7f5" } },
    { id: "ignbase", type: "raster", source: "ignbase", paint: { "raster-opacity": 0.6, "raster-saturation": -0.6 } },
    { id: "catastro", type: "raster", source: "catastro", minzoom: 14 },
  ],
);

export type BaseStyle = {
  id: string;
  label: string;
  description: string;
  style: string | StyleSpecification;
  /** Colores para la miniatura del selector (renderizada en CSS, sin pedir teselas). */
  thumb: { bg: string; a: string; b: string; road: string };
  dark?: boolean;
  terrain?: boolean;
  note?: string;
  /** Recolorear con la paleta de Heredai (solo mapas vectoriales). */
  tone?: "claro" | "oscuro";
};

export const BASE_STYLES: BaseStyle[] = [
  {
    id: "estandar",
    label: "Estándar",
    description: "Callejero completo (OpenStreetMap · OpenFreeMap Liberty)",
    style: "https://tiles.openfreemap.org/styles/liberty",
    thumb: { bg: "#eeebe3", a: "#dcdbc6", b: "#c9d0cb", road: "#ffffff" },
    tone: "claro",
  },
  {
    id: "minimalista",
    label: "Minimalista",
    description: "Tonos neutros para resaltar los datos (OpenFreeMap Positron)",
    style: "https://tiles.openfreemap.org/styles/positron",
    thumb: { bg: "#eeebe3", a: "#e7e3d9", b: "#c9d0cb", road: "#ffffff" },
    tone: "claro",
  },
  {
    id: "cartografico",
    label: "Cartográfico",
    description: "Mapa base vectorial oficial del IGN (MTN)",
    style: "https://vt-mapabase.idee.es/files/styles/mapaBase_scn_color1_CNIG.json",
    thumb: { bg: "#eeebe3", a: "#dcdbc6", b: "#c9d0cb", road: "#e8d3c8" },
    tone: "claro",
  },
  {
    id: "satelite",
    label: "Satélite",
    description: "Ortofoto PNOA máxima actualidad (IGN)",
    style: satellite,
    thumb: { bg: "#3b4a35", a: "#56634a", b: "#2e3d4f", road: "#a39b8b" },
    dark: true,
  },
  {
    id: "hibrido",
    label: "Híbrido",
    description: "Ortofoto PNOA con viales y topónimos del IGN",
    style: hybrid,
    thumb: { bg: "#3b4a35", a: "#56634a", b: "#2e3d4f", road: "#ffd54a" },
    dark: true,
  },
  {
    id: "terreno",
    label: "Terreno",
    description: "Relieve MDT del IGN con sombreado y 3D",
    style: terrain,
    thumb: { bg: "#e9e3d3", a: "#c9bd9c", b: "#a9b99a", road: "#f8f5ee" },
    terrain: true,
  },
  {
    id: "catastral",
    label: "Catastral",
    description: "Cartografía oficial del Catastro (WMS) sobre base IGN — visible desde zoom 14",
    style: cadastral,
    thumb: { bg: "#f7f7f5", a: "#ffffff", b: "#e8e8e8", road: "#d9534f" },
    note: "El WMS del Catastro se solicita desde tu navegador. Cita: Dirección General del Catastro.",
  },
  {
    id: "oscuro",
    label: "Oscuro",
    description: "Modo nocturno (OpenFreeMap Dark)",
    style: "https://tiles.openfreemap.org/styles/dark",
    thumb: { bg: "#1f1f15", a: "#26271b", b: "#1a201e", road: "#45432f" },
    tone: "oscuro",
    dark: true,
  },
];

export const SPAIN_VIEW = { center: [-3.7, 40.2] as [number, number], zoom: 5.2, bearing: 0, pitch: 0 };
