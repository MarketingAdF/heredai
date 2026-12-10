export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : new Intl.NumberFormat("es-ES").format(Math.round(n)));
export const fmtNum = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("es-ES", { maximumFractionDigits: d }).format(n);
export const fmtEur = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(n);
export const fmtM2 = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${fmtInt(n)} m²`);
export const fmtDate = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" }) : "—");
export const fmtDateTime = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString("es-ES", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const fmtBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`);
export const relTime = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = (Date.now() - new Date(s).getTime()) / 1000;
  if (d < 60) return "hace un momento";
  if (d < 3600) return `hace ${Math.floor(d / 60)} min`;
  if (d < 86400) return `hace ${Math.floor(d / 3600)} h`;
  return `hace ${Math.floor(d / 86400)} d`;
};

export const OWNER_STATUS_LABELS: Record<string, string> = {
  titularidad_aparentemente_vigente: "Titularidad aparentemente vigente",
  titular_fallecido_acreditado: "Titular fallecido acreditado",
  indicios_fallecimiento_pendientes: "Indicios de fallecimiento pendientes de verificar",
  posible_sucesion: "Posible sucesión hereditaria",
  herencia_en_tramitacion: "Herencia en tramitación",
  herencia_adjudicada: "Herencia adjudicada",
  varios_titulares: "Varios titulares",
  titularidad_desconocida: "Titularidad desconocida",
  informacion_insuficiente: "Información insuficiente",
};

export const EVIDENCE_LABELS: Record<string, string> = {
  hecho_acreditado: "Hecho acreditado",
  indicio: "Indicio",
  hipotesis: "Hipótesis",
  pendiente: "Pendiente de verificar",
};

export const CONDITION_LABELS: Record<string, string> = {
  functional: "Funcional",
  declined: "Deteriorado",
  ruin: "Ruina",
  demolished: "Demolido",
  projected: "Proyectado",
  underConstruction: "En construcción",
};

export const LEAD_STATUS_LABELS: Record<string, string> = {
  identidad_confirmada: "Identidad confirmada",
  coincidencia_probable: "Coincidencia probable",
  no_confirmada: "No confirmada",
  descartado: "Descartado",
};

export const TASK_STATUS_LABELS: Record<string, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  esperando_respuesta: "Esperando respuesta",
  completada: "Completada",
  cancelada: "Cancelada",
};

export const SUCCESSION_LABELS: Record<string, string> = {
  sin_verificar: "Sin verificar",
  comunidad_hereditaria: "Comunidad hereditaria",
  en_tramitacion: "En tramitación",
  adjudicada: "Adjudicada",
  yacente: "Herencia yacente",
  desconocida: "Desconocida",
};

export const ROLE_LABELS: Record<string, string> = { admin: "Administrador", analyst: "Analista", agent: "Gestor comercial", viewer: "Consulta" };

// Códigos de uso INSPIRE (CadastralParcel / Building currentUse)
export const USE_LABELS: Record<string, string> = {
  "1_residential": "Residencial",
  "2_agriculture": "Agrario",
  "3_industrial": "Industrial",
  "4_1_office": "Oficinas",
  "4_2_retail": "Comercial",
  "4_3_publicServices": "Servicios públicos",
};
export const useLabel = (u: string | null | undefined) => (u ? USE_LABELS[u] ?? u : "—");

export const REGIME_LABELS: Record<string, string> = {
  comun: "Catastro común",
  foral_navarra: "Catastro foral de Navarra",
  foral_araba: "Catastro foral de Álava",
  foral_gipuzkoa: "Catastro foral de Gipuzkoa",
  foral_bizkaia: "Catastro foral de Bizkaia",
};
