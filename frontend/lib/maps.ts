// Enlaces a Google Maps con su formato público de URL (https://developers.google.com/maps/documentation/urls).
// No usan ninguna clave ni API de pago: abren Google Maps en una pestaña nueva.

type Punto = { lat: number | null | undefined; lon: number | null | undefined };

function valido(p: Punto): p is { lat: number; lon: number } {
  return typeof p.lat === "number" && typeof p.lon === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lon);
}

/** Street View en la panorámica más cercana al punto (si Google no tiene ninguna, abre el mapa). */
export function streetViewUrl(p: Punto): string | null {
  if (!valido(p)) return null;
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
}

/** Google Maps centrado en la vivienda. */
export function googleMapsUrl(p: Punto): string | null {
  if (!valido(p)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
}
