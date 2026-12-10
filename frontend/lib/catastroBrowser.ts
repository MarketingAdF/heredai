import { api } from "./api";
import type { Parcel } from "./types";

/**
 * Consulta de datos NO protegidos del Catastro desde el navegador del usuario.
 *
 * Se usa solo cuando el servidor no puede alcanzar el Catastro (p. ej. alojamiento fuera de
 * España o filtrado de red). El servicio oficial OVC JSON publica `Access-Control-Allow-Origin: *`,
 * de modo que el navegador puede consultarlo directamente. La respuesta ORIGINAL se envía al
 * backend (/api/catastro/relay), que la valida, la registra en el log de consultas y la guarda.
 * No se modifica, inventa ni completa ningún dato.
 */

const BASE = "https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero";

async function ovc(path: string, params: Record<string, string>) {
  const url = `${BASE}/${path}?${new URLSearchParams(params).toString()}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Catastro respondió ${res.status}`);
  return res.json();
}

export async function relayLookupAt(lon: number, lat: number): Promise<Parcel | null> {
  const payload = await ovc("COVCCoordenadas.svc/json/Consulta_RCCOOR", {
    CoorX: lon.toFixed(7),
    CoorY: lat.toFixed(7),
    SRS: "EPSG:4326",
  });
  const r = await api<{ parcels: Parcel[] }>("/catastro/relay", { method: "POST", json: { kind: "Consulta_RCCOOR", payload, lon, lat } });
  const p = r.parcels?.[0];
  if (!p) return null;
  await relayDetails(p.cadastral_ref, lon, lat).catch(() => undefined);
  return api<Parcel>(`/parcels/${p.id}`);
}

export async function relayDetails(rc: string, lon?: number | null, lat?: number | null) {
  const payload = await ovc("COVCCallejero.svc/json/Consulta_DNPRC", { Provincia: "", Municipio: "", RefCat: rc });
  return api<{ properties: number; list_only: boolean; rcs: string[] }>("/catastro/relay", {
    method: "POST",
    json: { kind: "Consulta_DNPRC", payload, lon: lon ?? null, lat: lat ?? null },
  });
}
