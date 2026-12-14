"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Map as MLMap, MapGeoJSONFeature, StyleSpecification } from "maplibre-gl";
import { Box, ChevronRight, Compass, Globe, Locate, Radar, X } from "lucide-react";
import { api, ApiError, getToken } from "@/lib/api";
import { BASE_STYLES, SPAIN_VIEW } from "@/lib/mapStyles";
import { recolorStyle } from "@/lib/brandMap";
import {
  COVERAGE_COLORS, COVERAGE_LABELS, DEFAULT_VISIBILITY, EMPTY_FC, INTERACTIVE_LAYERS, PREFIX, STAR_IMAGE, addStarImage, mergeStyle, syncOverlays,
  type OverlayKey, type OverlayState,
} from "@/lib/overlays";
import type { CaseSummary, LookupResult, Municipality, Parcel } from "@/lib/types";
import { relayLookupAt, relayDetails } from "@/lib/catastroBrowser";
import { FLY_EVENT, type FlyDetail } from "@/components/GlobalSearch";
import { fmtInt, fmtNum, OWNER_STATUS_LABELS } from "@/lib/format";
import { LevelBadge, StageBadge, Spinner } from "@/components/ui";
import StyleSwitcher from "./StyleSwitcher";
import LayerPanel from "./LayerPanel";
import CaseFilter, { EMPTY_CASE_FILTER, matchCaseFilter, type CaseFilterValue } from "./CaseFilter";
import ParcelSheet, { type LookupState } from "./ParcelSheet";

const VIEW_KEY = "ii.mapview.v1";
const PARCEL_ZOOM = 15;

type Persisted = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
  style: string;
  visibility: Record<OverlayKey, boolean>;
  terrain3d: boolean;
};

function loadPersisted(): Persisted {
  const def: Persisted = { ...SPAIN_VIEW, style: "estandar", visibility: DEFAULT_VISIBILITY, terrain3d: false };
  try {
    const raw = window.localStorage.getItem(VIEW_KEY);
    if (!raw) return def;
    const p = JSON.parse(raw);
    return { ...def, ...p, visibility: { ...DEFAULT_VISIBILITY, ...(p.visibility ?? {}) } };
  } catch {
    return def;
  }
}

function selectionGeo(p: Parcel | null): GeoJSON.FeatureCollection {
  if (!p) return EMPTY_FC;
  if (p.geometry) return { type: "FeatureCollection", features: [{ type: "Feature", geometry: p.geometry, properties: {} }] };
  if (p.lon !== null && p.lat !== null) return { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: {} }] };
  return EMPTY_FC;
}

type MunCard = { ine_code: string; name: string; province_name: string; coverage_status: string; research_active: boolean; cases: number };

export default function MapExplorer() {
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const initial = useRef<Persisted | null>(null);
  const [ready, setReady] = useState(false);
  const [styleId, setStyleId] = useState("estandar");
  const [visibility, setVisibility] = useState<Record<OverlayKey, boolean>>(DEFAULT_VISIBILITY);
  const [terrain3d, setTerrain3d] = useState(false);
  const [lookup, setLookup] = useState<LookupState | null>(null);
  const [creating, setCreating] = useState(false);
  const [peek, setPeek] = useState<CaseSummary | null>(null);
  const [mun, setMun] = useState<MunCard | null>(null);
  const [zones, setZones] = useState<Municipality[]>([]);
  const [hud, setHud] = useState({ zoom: SPAIN_VIEW.zoom, lon: SPAIN_VIEW.center[0], lat: SPAIN_VIEW.center[1] });
  const [styleError, setStyleError] = useState<string | null>(null);
  const [tileWarning, setTileWarning] = useState<string | null>(null);

  const stateRef = useRef<OverlayState>({ visibility: DEFAULT_VISIBILITY, selectedParcelId: null, selectedGeo: EMPTY_FC, casesData: EMPTY_FC, dark: false });
  const lookupSeq = useRef(0);

  // ---------- persistencia ----------
  const persist = useCallback(() => {
    const m = mapRef.current;
    if (!m) return;
    const c = m.getCenter();
    const p: Persisted = {
      center: [c.lng, c.lat], zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch(),
      style: styleIdRef.current, visibility: stateRef.current.visibility, terrain3d: terrainRef.current,
    };
    window.localStorage.setItem(VIEW_KEY, JSON.stringify(p));
  }, []);
  const styleIdRef = useRef(styleId);
  const terrainRef = useRef(terrain3d);

  // ---------- estilos ----------
  const applyStyle = useCallback((id: string) => {
    const m = mapRef.current;
    const def = BASE_STYLES.find((s) => s.id === id) ?? BASE_STYLES[0];
    stateRef.current = { ...stateRef.current, dark: !!def.dark };
    styleIdRef.current = def.id;
    setStyleId(def.id);
    setStyleError(null);
    setTileWarning(null);
    if (!m) return;
    m.setStyle(def.style as string | StyleSpecification, {
      diff: false,
      transformStyle: (_prev, next) =>
        mergeStyle(def.tone ? recolorStyle(next as StyleSpecification, def.tone) : (next as StyleSpecification), stateRef.current),
    });
    m.once("style.load", () => {
      applyTerrain(terrainRef.current);
      if (def.terrain && !terrainRef.current) m.easeTo({ pitch: Math.max(m.getPitch(), 45), duration: 600 });
    });
    persist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persist]);

  const applyTerrain = useCallback((on: boolean) => {
    const m = mapRef.current;
    if (!m || !m.getSource(`${PREFIX}dem`)) return;
    m.setTerrain(on ? { source: `${PREFIX}dem`, exaggeration: 1.4 } : null);
  }, []);

  // ---------- datos CRM ----------
  const [allCases, setAllCases] = useState<GeoJSON.Feature[]>([]);
  const [caseFilter, setCaseFilter] = useState<CaseFilterValue>(EMPTY_CASE_FILTER);
  const loadCases = useCallback(async () => {
    try {
      const fc = await api<GeoJSON.FeatureCollection>("/map/cases.geojson");
      setAllCases(fc.features);
    } catch {
      /* el mapa sigue funcionando sin expedientes */
    }
  }, []);
  // El filtro se aplica a los datos (no a la capa) para que los grupos de puntos cuenten solo lo filtrado.
  useEffect(() => {
    const fc: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: allCases.filter((f) => matchCaseFilter(f, caseFilter)) };
    stateRef.current = { ...stateRef.current, casesData: fc };
    const src = mapRef.current?.getSource(`${PREFIX}cases`) as { setData?: (d: unknown) => void } | undefined;
    src?.setData?.(fc);
  }, [allCases, caseFilter]);

  const setSelection = useCallback((p: Parcel | null) => {
    const geo = selectionGeo(p);
    stateRef.current = { ...stateRef.current, selectedParcelId: p?.id ?? null, selectedGeo: geo };
    const src = mapRef.current?.getSource(`${PREFIX}selected`) as { setData?: (d: unknown) => void } | undefined;
    src?.setData?.(geo);
  }, []);

  // ---------- consulta de parcelas ----------
  const runRelay = useCallback(
    async (lon: number, lat: number, seq: number) => {
      setLookup((s) => (s ? { ...s, relay: "running", relayError: null } : s));
      try {
        const parcel = await relayLookupAt(lon, lat);
        if (seq !== lookupSeq.current) return;
        if (parcel) {
          setSelection(parcel);
          setLookup((s) => ({ ...(s as LookupState), relay: "ok", result: { ...(s?.result ?? {}), parcel, approximate: false } }));
        } else {
          setLookup((s) => ({ ...(s as LookupState), relay: "ok", result: { ...(s?.result ?? {}), message: "El Catastro no devuelve ninguna parcela en ese punto." } }));
        }
      } catch (e) {
        if (seq !== lookupSeq.current) return;
        setLookup((s) => (s ? { ...s, relay: "failed", relayError: e instanceof Error ? e.message : String(e) } : s));
      }
    },
    [setSelection],
  );

  const lookupAt = useCallback(
    async (lon: number, lat: number) => {
      const seq = ++lookupSeq.current;
      setPeek(null);
      setMun(null);
      setLookup({ loading: true, phase: "Consultando Catastro…", result: null });
      setSelection({ id: "tmp", lon, lat, geometry: null } as unknown as Parcel);
      try {
        const r = await api<LookupResult>(`/catastro/at?lon=${lon}&lat=${lat}`);
        if (seq !== lookupSeq.current) return;
        setLookup({ loading: false, result: r, relay: "idle" });
        if (r.parcel) setSelection(r.parcel);
        if (r.catastro_unreachable) runRelay(lon, lat, seq);
      } catch (e) {
        if (seq !== lookupSeq.current) return;
        setLookup({ loading: false, result: null, error: e instanceof Error ? e.message : String(e) });
      }
    },
    [runRelay, setSelection],
  );

  const lookupRc = useCallback(
    async (rc: string) => {
      const seq = ++lookupSeq.current;
      setPeek(null);
      setMun(null);
      setLookup({ loading: true, phase: `Consultando ${rc}…`, result: null });
      try {
        const r = await api<LookupResult>(`/catastro/parcel/${encodeURIComponent(rc)}`);
        if (seq !== lookupSeq.current) return;
        let parcel = r.parcel;
        if (r.catastro_unreachable && parcel) {
          try {
            await relayDetails(rc, parcel.lon, parcel.lat);
            parcel = await api<Parcel>(`/parcels/${parcel.id}`);
          } catch {
            /* se muestra lo disponible */
          }
        }
        setLookup({ loading: false, result: { ...r, parcel } });
        if (parcel) {
          setSelection(parcel);
          if (parcel.lon !== null && parcel.lat !== null) mapRef.current?.flyTo({ center: [parcel.lon, parcel.lat], zoom: 18, essential: true });
        }
      } catch (e) {
        if (seq !== lookupSeq.current) return;
        setLookup({ loading: false, result: null, error: e instanceof Error ? e.message : String(e) });
      }
    },
    [setSelection],
  );

  const openParcelById = useCallback(
    async (id: string) => {
      const seq = ++lookupSeq.current;
      setPeek(null);
      setMun(null);
      setLookup({ loading: true, phase: "Cargando parcela…", result: null });
      try {
        const p = await api<Parcel>(`/parcels/${id}`);
        if (seq !== lookupSeq.current) return;
        setLookup({ loading: false, result: { parcel: p, source: "local" } });
        setSelection(p);
      } catch (e) {
        setLookup({ loading: false, result: null, error: e instanceof Error ? e.message : String(e) });
      }
    },
    [setSelection],
  );

  // ---------- inicialización ----------
  useEffect(() => {
    let disposed = false;
    const saved = loadPersisted();
    initial.current = saved;
    setVisibility(saved.visibility);
    setTerrain3d(saved.terrain3d);
    terrainRef.current = saved.terrain3d;
    setHud({ zoom: saved.zoom, lon: saved.center[0], lat: saved.center[1] });
    const def = BASE_STYLES.find((s) => s.id === saved.style) ?? BASE_STYLES[0];
    styleIdRef.current = def.id;
    setStyleId(def.id);
    stateRef.current = { ...stateRef.current, visibility: saved.visibility, dark: !!def.dark };

    (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      if (disposed || !container.current) return;
      const origin = window.location.origin;
      const map = new maplibregl.Map({
        container: container.current,
        style: { version: 8, sources: {}, layers: [] },
        center: saved.center,
        zoom: saved.zoom,
        bearing: saved.bearing,
        pitch: saved.pitch,
        maxPitch: 75,
        hash: false,
        attributionControl: { compact: true },
        transformRequest: (url) => {
          if (url.startsWith(`${origin}/api/`)) return { url, headers: { Authorization: `Bearer ${getToken() ?? ""}` } };
          return { url };
        },
      });
      mapRef.current = map;
      map.setStyle(def.style as string | StyleSpecification, {
        diff: false,
        transformStyle: (_prev, next) =>
        mergeStyle(def.tone ? recolorStyle(next as StyleSpecification, def.tone) : (next as StyleSpecification), stateRef.current),
      });
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
      map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), "top-right");
      map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");

      map.on("error", (e) => {
        const ev = e as { error?: Error; sourceId?: string; tile?: unknown };
        const msg = ev.error?.message ?? "";
        if (ev.sourceId || ev.tile) {
          // Fallo de teselas de un servicio externo: aviso breve, el resto del mapa sigue.
          let host = ev.sourceId ?? "";
          const m = msg.match(/https?:\/\/([^/\s]+)/);
          if (m) host = m[1];
          setTileWarning(host);
          return;
        }
        if (/style/i.test(msg)) setStyleError(msg.replace(/https?:\/\/\S+/g, "").slice(0, 160));
      });
      map.on("styleimagemissing", (e) => {
        if ((e as { id?: string }).id === STAR_IMAGE) addStarImage(map);
      });
      map.on("style.load", () => {
        if (!disposed) {
          setReady(true);
          applyTerrain(terrainRef.current);
        }
      });
      map.on("moveend", () => {
        const c = map.getCenter();
        setHud({ zoom: map.getZoom(), lon: c.lng, lat: c.lat });
        persist();
      });
      map.on("mousemove", (e) => {
        const f = map.queryRenderedFeatures(e.point, { layers: INTERACTIVE_LAYERS.filter((l) => map.getLayer(l)) });
        map.getCanvas().style.cursor = f.length ? "pointer" : map.getZoom() >= PARCEL_ZOOM ? "crosshair" : "";
      });
      map.on("click", async (e) => {
        const layers = INTERACTIVE_LAYERS.concat([`${PREFIX}mun-fill`]).filter((l) => map.getLayer(l));
        const feats: MapGeoJSONFeature[] = map.queryRenderedFeatures(e.point, { layers });
        const cluster = feats.find((f) => f.layer.id === `${PREFIX}cases-cluster`);
        if (cluster) {
          const src = map.getSource(`${PREFIX}cases`) as unknown as { getClusterExpansionZoom: (id: number) => Promise<number> };
          const z = await src.getClusterExpansionZoom(cluster.properties.cluster_id as number);
          map.easeTo({ center: (cluster.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z + 0.5 });
          return;
        }
        const casePt = feats.find((f) => f.layer.id === `${PREFIX}cases-point` || f.layer.id === `${PREFIX}top-star`);
        if (casePt) {
          setLookup(null);
          setMun(null);
          try {
            setPeek(await api<CaseSummary>(`/cases/${casePt.properties.id}`));
          } catch {
            /* ignorado */
          }
          return;
        }
        if (map.getZoom() >= PARCEL_ZOOM) {
          const parcel = feats.find((f) => f.layer.id.startsWith(`${PREFIX}parcels`));
          if (parcel?.properties?.id) {
            openParcelById(parcel.properties.id as string);
            return;
          }
          lookupAt(e.lngLat.lng, e.lngLat.lat);
          return;
        }
        const m = feats.find((f) => f.layer.id === `${PREFIX}mun-fill`);
        if (m) {
          setLookup(null);
          setPeek(null);
          setMun(m.properties as unknown as MunCard);
        }
      });
      loadCases();
    })();

    api<Municipality[]>("/municipalities?active=true&limit=50").then(setZones).catch(() => undefined);

    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- búsqueda global ----------
  useEffect(() => {
    const h = (ev: Event) => {
      const d = (ev as CustomEvent<FlyDetail>).detail;
      const m = mapRef.current;
      if (!m) return;
      if (d.bbox) {
        m.fitBounds([[d.bbox[0], d.bbox[1]], [d.bbox[2], d.bbox[3]]], { padding: 60, duration: 1200 });
      } else if (d.rc) {
        lookupRc(d.rc);
      } else if (d.lon !== undefined && d.lat !== undefined) {
        m.flyTo({ center: [d.lon, d.lat], zoom: d.zoom ?? 17, essential: true });
        if (d.select) m.once("moveend", () => lookupAt(d.lon as number, d.lat as number));
      }
    };
    window.addEventListener(FLY_EVENT, h);
    return () => window.removeEventListener(FLY_EVENT, h);
  }, [lookupAt, lookupRc]);

  // ---------- capas ----------
  function toggle(k: OverlayKey) {
    setVisibility((v) => {
      const next = { ...v, [k]: !v[k] };
      stateRef.current = { ...stateRef.current, visibility: next };
      if (mapRef.current) syncOverlays(mapRef.current, stateRef.current);
      if (k === "buildings3d" && next.buildings3d && mapRef.current && mapRef.current.getPitch() < 30) mapRef.current.easeTo({ pitch: 55, zoom: Math.max(mapRef.current.getZoom(), 16) });
      setTimeout(persist, 0);
      return next;
    });
  }

  function setTerrain(on: boolean) {
    setTerrain3d(on);
    terrainRef.current = on;
    applyTerrain(on);
    if (on && mapRef.current && mapRef.current.getPitch() < 30) mapRef.current.easeTo({ pitch: 60, duration: 800 });
    setTimeout(persist, 0);
  }

  async function createCase(p: Parcel) {
    setCreating(true);
    try {
      const c = await api<CaseSummary>("/cases", { method: "POST", json: { parcel_id: p.id } });
      await loadCases();
      router.push(`/expedientes/${c.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const d = e.detail as { case_id?: string } | string;
        if (typeof d === "object" && d?.case_id) router.push(`/expedientes/${d.case_id}`);
      }
      setLookup((s) => (s ? { ...s, error: e instanceof Error ? e.message : String(e) } : s));
    } finally {
      setCreating(false);
    }
  }

  function flyZone(z: Municipality | "spain") {
    const m = mapRef.current;
    if (!m) return;
    if (z === "spain") {
      m.flyTo({ ...SPAIN_VIEW, essential: true, duration: 1400 });
      return;
    }
    if (z.bbox) m.fitBounds([[z.bbox[0], z.bbox[1]], [z.bbox[2], z.bbox[3]]], { padding: 40, duration: 1400 });
  }

  const zoomHint = hud.zoom < PARCEL_ZOOM;

  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>

      {/* Barra superior: zonas activas */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex flex-wrap items-start gap-2 pr-14">
        <div className="glass pointer-events-auto flex items-center gap-1 p-1">
          <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => flyZone("spain")}>
            <Globe className="h-3.5 w-3.5" /> España
          </button>
          {zones.map((z) => (
            <button key={z.ine_code} className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => flyZone(z)} title={`${z.name} · ${COVERAGE_LABELS[z.coverage_status] ?? z.coverage_status}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: COVERAGE_COLORS[z.coverage_status] ?? "#a39f8c" }} />
              {z.name}
            </button>
          ))}
        </div>
        <CaseFilter features={allCases} value={caseFilter} onChange={setCaseFilter} />
        <div className="sm:hidden">
          <LayerPanel visibility={visibility} onToggle={toggle} terrain3d={terrain3d} onTerrain={setTerrain} defaultOpen={false} />
        </div>
        {zoomHint && (
          <div className="glass pointer-events-auto hidden items-center gap-2 px-3 py-2 text-xs text-slate-600 md:flex">
            <Locate className="h-3.5 w-3.5" /> Acércate (zoom {PARCEL_ZOOM}+) y haz clic para consultar una parcela
          </div>
        )}
      </div>

      {/* Panel izquierdo: ficha */}
      <div className="pointer-events-none absolute bottom-24 left-3 top-16 z-20 flex flex-col">
        {lookup && (
          <ParcelSheet
            state={lookup}
            creating={creating}
            onClose={() => {
              lookupSeq.current++;
              setLookup(null);
              setSelection(null);
            }}
            onCreateCase={createCase}
            onRetryRelay={() => {
              const p = lookup.result?.parcel;
              const sel = stateRef.current.selectedGeo.features[0]?.geometry as GeoJSON.Point | undefined;
              const lon = p?.lon ?? sel?.coordinates?.[0];
              const lat = p?.lat ?? sel?.coordinates?.[1];
              if (lon !== undefined && lat !== undefined && lon !== null && lat !== null) runRelay(lon, lat, lookupSeq.current);
            }}
          />
        )}
        {peek && <CasePeek c={peek} onClose={() => setPeek(null)} />}
        {mun && <MunicipalityPeek m={mun} onClose={() => setMun(null)} />}
      </div>

      {/* Panel derecho: capas */}
      <div className="pointer-events-none absolute right-14 top-3 z-10 hidden sm:block">
        <LayerPanel visibility={visibility} onToggle={toggle} terrain3d={terrain3d} onTerrain={setTerrain} />
      </div>

      {/* Inferior izquierda: selector de vista */}
      <div className="pointer-events-none absolute bottom-6 left-3 z-30">
        <StyleSwitcher value={styleId} onChange={applyStyle} />
      </div>

      {/* Inferior: HUD */}
      <div className="pointer-events-none absolute bottom-8 left-1/2 z-10 hidden -translate-x-1/2 md:block">
        <div className="glass flex items-center gap-3 px-3 py-1.5 font-mono text-[11px] text-slate-600">
          <span>z {fmtNum(hud.zoom, 1)}</span>
          <span>{hud.lat.toFixed(5)}, {hud.lon.toFixed(5)}</span>
          <button
            className="pointer-events-auto flex items-center gap-1 font-sans text-slate-500 hover:text-slate-900"
            onClick={() => mapRef.current?.easeTo({ pitch: (mapRef.current?.getPitch() ?? 0) > 10 ? 0 : 60, bearing: 0 })}
            title="Alternar vista 2D/3D"
          >
            <Box className="h-3.5 w-3.5" /> 2D/3D
          </button>
          <button className="pointer-events-auto flex items-center gap-1 font-sans text-slate-500 hover:text-slate-900" onClick={() => mapRef.current?.easeTo({ bearing: 0, pitch: 0 })} title="Orientar al norte">
            <Compass className="h-3.5 w-3.5" /> Norte
          </button>
        </div>
      </div>

      {!ready && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-50/60">
          <Spinner className="h-6 w-6" />
        </div>
      )}
      {styleError && (
        <div className="absolute bottom-24 left-1/2 z-40 max-w-md -translate-x-1/2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow">
          No se pudo cargar la vista seleccionada{styleError ? ` (${styleError})` : ""}. Prueba otra vista.
        </div>
      )}
      {!styleError && tileWarning && (
        <div className="absolute bottom-24 left-1/2 z-40 flex max-w-md -translate-x-1/2 items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow">
          <span>Algunas teselas de <b>{tileWarning}</b> no respondieron; se reintentarán al mover el mapa.</span>
          <button className="rounded p-0.5 hover:bg-amber-100" onClick={() => setTileWarning(null)} aria-label="Cerrar aviso">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function CasePeek({ c, onClose }: { c: CaseSummary; onClose: () => void }) {
  return (
    <div className="glass pointer-events-auto w-[min(94vw,360px)] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono text-xs text-slate-500">{c.code}</div>
          <div className="truncate font-semibold">{c.title}</div>
          <div className="truncate text-xs text-slate-500">{[c.municipality, c.province].filter(Boolean).join(" · ")}</div>
        </div>
        <button className="btn-ghost p-1" onClick={onClose} aria-label="Cerrar"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <StageBadge stage={c.stage} />
        <LevelBadge level={c.scores.abandonment_level} />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          ["Abandono", c.scores.abandonment],
          ["Complejidad", c.scores.legal_complexity],
          ["Interés", c.scores.commercial],
        ].map(([l, v]) => (
          <div key={l as string} className="rounded-xl bg-slate-50 py-2">
            <div className="text-lg font-semibold tabular-nums">{v === null ? "—" : Math.round(v as number)}</div>
            <div className="text-[10px] uppercase tracking-wide text-slate-500">{l}</div>
          </div>
        ))}
      </div>
      {c.owner_status && <div className="mt-2 text-xs text-slate-600">Titularidad: {OWNER_STATUS_LABELS[c.owner_status] ?? c.owner_status}</div>}
      <Link href={`/expedientes/${c.id}`} className="btn-primary mt-3 w-full">
        Abrir expediente <ChevronRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

function MunicipalityPeek({ m, onClose }: { m: MunCard; onClose: () => void }) {
  return (
    <div className="glass pointer-events-auto w-[min(94vw,340px)] p-4">
      <div className="flex items-start justify-between">
        <div>
          <div className="label">Municipio · INE {m.ine_code}</div>
          <div className="text-lg font-semibold">{m.name}</div>
          <div className="text-xs text-slate-500">{m.province_name}</div>
        </div>
        <button className="btn-ghost p-1" onClick={onClose} aria-label="Cerrar"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className="chip" style={{ background: `${COVERAGE_COLORS[m.coverage_status] ?? "#a39f8c"}33`, color: "#2a2a1c" }}>
          {COVERAGE_LABELS[m.coverage_status] ?? m.coverage_status}
        </span>
        {m.research_active && <span className="chip bg-brand-50 text-brand-700">Zona de investigación activa</span>}
        <span className="chip bg-slate-100 text-slate-600">{fmtInt(m.cases)} expedientes</span>
      </div>
      <Link href={`/rastreo?ine=${m.ine_code}`} className="btn-outline mt-3 w-full">
        <Radar className="h-4 w-4" /> Ver progreso y rastreo
      </Link>
    </div>
  );
}
