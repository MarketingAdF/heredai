export type User = { id: string; email: string; full_name: string; role: "admin" | "analyst" | "agent" | "viewer"; active: boolean; last_login_at?: string | null };

export type Stage = { id: string; key: string; label: string; color: string; position?: number; is_terminal?: boolean; active?: boolean };

export type Factor = { code: string; points: number; description: string; source: string; evidence_level: string };

export type Building = { inspire_id: string; condition: string | null; year_built: number | null; current_use: string | null; n_dwellings: number | null; floors_above_ground: number | null; official_area_m2: number | null };

export type PropertyUnit = {
  cadastral_ref20: string;
  address?: string | null;
  use?: string | null;
  built_area_m2?: number | null;
  year_built?: number | null;
  participation_pct?: number | null;
  [k: string]: unknown;
};

export type Parcel = {
  id: string;
  cadastral_ref: string;
  address: string | null;
  postal_code: string | null;
  municipality_id: string | null;
  municipality_name: string | null;
  province_name: string | null;
  area_m2: number | null;
  built_area_m2: number | null;
  land_use: string | null;
  is_residential: boolean | null;
  year_built: number | null;
  worst_condition: string | null;
  n_buildings: number | null;
  n_dwellings: number | null;
  floors_max: number | null;
  process_status: string;
  discard_reason: string | null;
  abandonment: { score: number | null; level: string | null; confidence: number | null; factors: Factor[] };
  source: string | null;
  fetched_at: string | null;
  lon: number | null;
  lat: number | null;
  geometry: GeoJSON.Geometry | null;
  properties: PropertyUnit[];
  buildings: Building[];
  case_id: string | null;
  links: Record<string, string>;
};

export type LookupResult = {
  parcel?: Parcel | null;
  source?: string;
  approximate?: boolean;
  catastro_unreachable?: boolean;
  catastro_error?: string;
  steps?: Record<string, string>;
  message?: string;
  nearest_portal?: Record<string, unknown>;
};

export type Scores = {
  abandonment: number | null;
  abandonment_level: string | null;
  abandonment_confidence: number | null;
  legal_complexity: number | null;
  commercial: number | null;
  research: number | null;
  top?: boolean;
};

export type CaseSummary = {
  id: string;
  code: string;
  title: string;
  origin: string;
  stage: Stage | null;
  cadastral_ref: string | null;
  parcel_id: string | null;
  address: string | null;
  municipality: string | null;
  province: string | null;
  area_m2: number | null;
  built_area_m2: number | null;
  year_built: number | null;
  owner_status: string | null;
  succession_status: string | null;
  conservation_state: string | null;
  scores: Scores;
  prices: Record<string, number | null>;
  contact: { person: string | null; channel: string | null; status: string | null; last_contact_at: string | null; next_followup_at: string | null; result?: string | null; leads_confirmed?: number; known?: boolean };
  next_action: string | null;
  priority: number;
  registry_status: string | null;
  cover_attachment_id: string | null;
  lon: number | null;
  lat: number | null;
  created_at: string;
  updated_at: string;
};

export type Note = { id: string; kind: string; body: string; link_url: string | null; pinned: boolean; author: string | null; author_id: string | null; created_at: string; updated_at: string };
export type Attachment = { id: string; kind: string; filename: string; content_type: string; size_bytes: number; caption: string | null; uploaded_by: string | null; created_at: string; is_sensitive: boolean };
export type Evidence = { id: string; kind: string; source_key: string; url: string | null; summary: string; data: Record<string, unknown> | null; evidence_level: string; confidence: number | null; observed_at: string | null; created_at: string; attachment_id: string | null; reviewed: boolean };
export type Party = { id: string; role: string; evidence_level: string; source_note: string; person: { id: string; full_name: string; kind: string; life_status: string; life_status_evidence: string | null; has_tax_id: boolean }; attachment_id: string | null };
export type Ownership = { id: string; person: string; person_id: string; role: string; share_pct: number | null; source_key: string; source_detail: string | null; consulted_at: string | null; result: string | null; verification_status: string; attachment_id: string | null };
export type Lead = { id: string; related_name: string; source_key: string; url: string | null; consulted_at: string; match_reason: string; confidence: number | null; channel: string | null; value: string | null; validation_status: string; legal_basis: string };
export type Deal = { id: string; kind: string; amount: number | null; date: string | null; status: string; notes: string | null };
export type LegalTask = { id: string; case_id: string; kind: string; title: string; status: string; due_date: string | null; instructions: string | null; official_url: string | null; cost_estimate_eur: number | null; legal_basis: string | null; result: string | null; attachment_id: string | null; created_at: string; case_code?: string | null };

export type Succession = { id: string; status: string; evidence_level: string; deceased_person_id: string | null; death_certificate_obtained: boolean; last_will_certificate_obtained: boolean; heirs_declaration: boolean; notary: string | null; notes: string | null };

export type ScoreFactor = { code: string; points: number; description: string };
export type StreetEnv = {
  nivel: string | null; descripcion: string; calle: string | null; clase_osm: string | null; coincide_con_direccion: boolean;
  comercios_100m: number; esquina: boolean; fuente: string; fecha: string;
};

export type CaseDetail = CaseSummary & {
  commercial_factors?: ScoreFactor[];
  street?: StreetEnv | null;
  parcel: Parcel | null;
  parties: Party[];
  ownerships: Ownership[];
  successions: Succession[];
  notes: Note[];
  attachments: Attachment[];
  evidences: Evidence[];
  contact_leads: Lead[];
  deals: Deal[];
  legal_tasks: LegalTask[];
};

export type Municipality = {
  id: string;
  ine_code: string;
  name: string;
  province_code: string;
  province_name: string;
  ccaa_name: string;
  cadastre_regime: string;
  cadastre_code: string | null;
  coverage_status: string;
  research_active: boolean;
  priority: number;
  ring_width_m: number;
  sectors_per_ring: number;
  stats: {
    cells_total?: number;
    cells_done?: number;
    cells_error?: number;
    cells_pending?: number;
    area_pct?: number;
    parcels_pending?: number;
    parcels_processed?: number;
    parcels_discarded?: number;
    parcels_error?: number;
    avg_cell_seconds?: number | null;
    eta_hours?: number | null;
    next_cell?: { ring: number; sector: number; order: number } | null;
    [k: string]: unknown;
  };
  last_run_at: string | null;
  center: [number, number] | null;
  center_source: string | null;
  bbox: [number, number, number, number] | null;
};

export type SearchHit = {
  type: "address" | "rc" | "case" | "municipality" | string;
  label: string;
  sublabel?: string;
  lat?: number;
  lng?: number;
  cadastral_ref?: string | null;
  parcel_id?: string | null;
  id?: string;
  ctype?: string;
  bbox?: [number, number, number, number];
  ine_code?: string;
  case_id?: string;
  research_active?: boolean;
};

export type JobRun = { id: string; automation_key: string | null; task_name: string; status: string; created_at: string; started_at: string | null; finished_at: string | null; result: Record<string, unknown>; error: string | null; source_key: string | null; cost_eur: number; retries: number; triggered_by: string | null; params: Record<string, unknown> };

export type Automation = { id: string; key: string; name: string; description: string; enabled: boolean; cron: string; config: Record<string, unknown>; requires_credentials: string | null; may_incur_cost: boolean; last_run_at: string | null; next_run_at: string | null; last_status: string | null; last_error: string | null };

export type DataSource = { key: string; name: string; kind: string; url: string; terms_url: string | null; licence: string | null; cost: string | null; automation: string | null; limits: string | null; status: string; last_check_at: string | null; last_check_result: string | null; queries_24h: number; ok_24h: number };
