// Diagnóstico de la conexión web → API (sin datos sensibles).
// Muestra a qué dirección reenvía la web las llamadas /api/* y si la API responde.
export const dynamic = "force-dynamic";

export async function GET() {
  const raw = process.env.BACKEND_URL;
  const destino = raw ?? "http://localhost:8000 (BACKEND_URL no definida)";
  const base = (raw ?? "http://localhost:8000").trim().replace(/\/+$/, "");
  const resultado: Record<string, unknown> = {
    backend_url_definida: raw !== undefined,
    destino,
    tiene_espacios_o_barra_final: raw !== undefined && raw !== raw.trim().replace(/\/+$/, ""),
  };
  try {
    const r = await fetch(`${base}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(90_000) });
    resultado.api_estado_http = r.status;
    resultado.api_respuesta = (await r.text()).slice(0, 200);
  } catch (e) {
    const err = e as Error & { cause?: { code?: string; message?: string } };
    resultado.api_error = `${err.name}: ${err.message}${err.cause ? ` (${err.cause.code ?? ""} ${err.cause.message ?? ""})` : ""}`;
  }
  console.log("[diagnostico]", JSON.stringify(resultado));
  return Response.json(resultado);
}
