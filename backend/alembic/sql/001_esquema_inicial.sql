BEGIN;

CREATE TABLE alembic_version (
    version_num VARCHAR(32) NOT NULL, 
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);

-- Running upgrade  -> 56bbb03d9d10

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE automations (
    id UUID NOT NULL, 
    key VARCHAR(60) NOT NULL, 
    name VARCHAR(200) NOT NULL, 
    description TEXT NOT NULL, 
    task_name VARCHAR(200) NOT NULL, 
    enabled BOOLEAN NOT NULL, 
    cron VARCHAR(100) NOT NULL, 
    config JSONB NOT NULL, 
    requires_credentials VARCHAR(200), 
    may_incur_cost BOOLEAN NOT NULL, 
    last_run_at TIMESTAMP WITH TIME ZONE, 
    next_run_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    UNIQUE (key)
);

CREATE TABLE budgets (
    id UUID NOT NULL, 
    category VARCHAR(40) NOT NULL, 
    monthly_limit_eur NUMERIC(12, 2) NOT NULL, 
    daily_limit_eur NUMERIC(12, 2) NOT NULL, 
    hard_stop BOOLEAN NOT NULL, 
    authorized_by VARCHAR(200), 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    UNIQUE (category)
);

CREATE TABLE daily_reports (
    id UUID NOT NULL, 
    report_date DATE NOT NULL, 
    scope VARCHAR(50) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    data JSONB NOT NULL, 
    markdown TEXT NOT NULL, 
    PRIMARY KEY (id)
);

CREATE INDEX ix_daily_reports_report_date ON daily_reports (report_date);

CREATE TABLE data_sources (
    key VARCHAR(50) NOT NULL, 
    name VARCHAR(200) NOT NULL, 
    kind VARCHAR(20) NOT NULL, 
    url VARCHAR(500), 
    terms_url VARCHAR(500), 
    licence VARCHAR(200), 
    cost VARCHAR(200), 
    automation VARCHAR(200), 
    limits TEXT, 
    status VARCHAR(30) NOT NULL, 
    last_check_at TIMESTAMP WITH TIME ZONE, 
    last_check_result TEXT, 
    enabled BOOLEAN NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (key)
);

CREATE TABLE job_runs (
    id UUID NOT NULL, 
    automation_key VARCHAR(60), 
    task_name VARCHAR(200) NOT NULL, 
    status VARCHAR(20) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    started_at TIMESTAMP WITH TIME ZONE, 
    finished_at TIMESTAMP WITH TIME ZONE, 
    params JSONB NOT NULL, 
    result JSONB NOT NULL, 
    error TEXT, 
    source_key VARCHAR(50), 
    cost_eur FLOAT NOT NULL, 
    retries INTEGER NOT NULL, 
    triggered_by VARCHAR(100) NOT NULL, 
    PRIMARY KEY (id)
);

CREATE INDEX ix_job_runs_automation_key ON job_runs (automation_key);

CREATE INDEX ix_job_runs_created_at ON job_runs (created_at);

CREATE INDEX ix_job_runs_status ON job_runs (status);

CREATE TABLE municipalities (
    id UUID NOT NULL, 
    ine_code VARCHAR(5) NOT NULL, 
    national_code VARCHAR(11), 
    name VARCHAR(200) NOT NULL, 
    province_code VARCHAR(2) NOT NULL, 
    province_name VARCHAR(100), 
    ccaa_code VARCHAR(2), 
    ccaa_name VARCHAR(100), 
    cadastre_regime VARCHAR(20) NOT NULL, 
    cadastre_code VARCHAR(10), 
    geom geometry(MULTIPOLYGON,4326), 
    geom_simplified geometry(MULTIPOLYGON,4326), 
    center geometry(POINT,4326), 
    center_source VARCHAR(50), 
    coverage_status VARCHAR(20) NOT NULL, 
    research_active BOOLEAN NOT NULL, 
    priority INTEGER NOT NULL, 
    ring_width_m INTEGER NOT NULL, 
    sectors_per_ring INTEGER NOT NULL, 
    stats JSONB NOT NULL, 
    last_run_at TIMESTAMP WITH TIME ZONE, 
    boundary_source VARCHAR(100), 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    UNIQUE (national_code)
);

CREATE INDEX idx_municipalities_center ON municipalities USING gist (center);

CREATE INDEX idx_municipalities_geom ON municipalities USING gist (geom);

CREATE INDEX idx_municipalities_geom_simplified ON municipalities USING gist (geom_simplified);

CREATE INDEX ix_municipalities_ccaa_code ON municipalities (ccaa_code);

CREATE INDEX ix_municipalities_coverage_status ON municipalities (coverage_status);

CREATE UNIQUE INDEX ix_municipalities_ine_code ON municipalities (ine_code);

CREATE INDEX ix_municipalities_name ON municipalities (name);

CREATE INDEX ix_municipalities_province_code ON municipalities (province_code);

CREATE INDEX ix_municipalities_research_active ON municipalities (research_active);

CREATE TABLE pipeline_stages (
    id UUID NOT NULL, 
    key VARCHAR(50) NOT NULL, 
    label VARCHAR(100) NOT NULL, 
    position INTEGER NOT NULL, 
    color VARCHAR(20) NOT NULL, 
    is_terminal BOOLEAN NOT NULL, 
    active BOOLEAN NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    UNIQUE (key)
);

CREATE TABLE users (
    id UUID NOT NULL, 
    email VARCHAR(255) NOT NULL, 
    full_name VARCHAR(200) NOT NULL, 
    password_hash VARCHAR(200) NOT NULL, 
    role VARCHAR(20) NOT NULL, 
    active BOOLEAN NOT NULL, 
    last_login_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE TABLE exploration_cells (
    id UUID NOT NULL, 
    municipality_id UUID NOT NULL, 
    ring INTEGER NOT NULL, 
    sector INTEGER NOT NULL, 
    order_index INTEGER NOT NULL, 
    priority_override INTEGER, 
    geom geometry(MULTIPOLYGON,4326), 
    center geometry(POINT,4326), 
    area_m2 FLOAT NOT NULL, 
    status VARCHAR(20) NOT NULL, 
    parcels_found INTEGER NOT NULL, 
    parcels_residential INTEGER NOT NULL, 
    parcels_discarded INTEGER NOT NULL, 
    candidates INTEGER NOT NULL, 
    attempts INTEGER NOT NULL, 
    last_error TEXT, 
    started_at TIMESTAMP WITH TIME ZONE, 
    processed_at TIMESTAMP WITH TIME ZONE, 
    duration_s FLOAT, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(municipality_id) REFERENCES municipalities (id) ON DELETE CASCADE, 
    CONSTRAINT uq_cell_ring_sector UNIQUE (municipality_id, ring, sector)
);

CREATE INDEX idx_exploration_cells_center ON exploration_cells USING gist (center);

CREATE INDEX idx_exploration_cells_geom ON exploration_cells USING gist (geom);

CREATE INDEX ix_exploration_cells_municipality_id ON exploration_cells (municipality_id);

CREATE INDEX ix_exploration_cells_order_index ON exploration_cells (order_index);

CREATE INDEX ix_exploration_cells_status ON exploration_cells (status);

CREATE TABLE persons (
    id UUID NOT NULL, 
    kind VARCHAR(10) NOT NULL, 
    full_name VARCHAR(300) NOT NULL, 
    tax_id_enc TEXT, 
    life_status VARCHAR(40) NOT NULL, 
    life_status_evidence VARCHAR(20) NOT NULL, 
    death_date DATE, 
    notes TEXT, 
    legal_basis TEXT NOT NULL, 
    source_description TEXT NOT NULL, 
    created_by UUID, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(created_by) REFERENCES users (id)
);

CREATE INDEX ix_persons_full_name ON persons (full_name);

CREATE TABLE source_queries (
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    source_key VARCHAR(50) NOT NULL, 
    operation VARCHAR(100) NOT NULL, 
    params JSONB NOT NULL, 
    status_code INTEGER, 
    ok BOOLEAN NOT NULL, 
    error TEXT, 
    duration_ms INTEGER, 
    bytes INTEGER, 
    via VARCHAR(20) NOT NULL, 
    actor VARCHAR(200), 
    purpose VARCHAR(200), 
    job_run_id UUID, 
    PRIMARY KEY (id), 
    FOREIGN KEY(job_run_id) REFERENCES job_runs (id) ON DELETE SET NULL
);

CREATE INDEX ix_source_queries_created_at ON source_queries (created_at);

CREATE INDEX ix_source_queries_ok ON source_queries (ok);

CREATE INDEX ix_source_queries_source_key ON source_queries (source_key);

CREATE TABLE parcels (
    id UUID NOT NULL, 
    cadastral_ref VARCHAR(14) NOT NULL, 
    municipality_id UUID, 
    cell_id UUID, 
    inspire_local_id VARCHAR(50), 
    label VARCHAR(50), 
    area_m2 FLOAT, 
    geom geometry(MULTIPOLYGON,4326), 
    centroid geometry(POINT,4326), 
    address TEXT, 
    postal_code VARCHAR(5), 
    province_name VARCHAR(100), 
    municipality_name VARCHAR(200), 
    land_use VARCHAR(100), 
    is_residential BOOLEAN, 
    year_built INTEGER, 
    worst_condition VARCHAR(30), 
    n_buildings INTEGER, 
    n_dwellings INTEGER, 
    floors_max INTEGER, 
    built_area_m2 FLOAT, 
    process_status VARCHAR(20) NOT NULL, 
    processed_at TIMESTAMP WITH TIME ZONE, 
    discard_reason VARCHAR(200), 
    abandonment_score FLOAT, 
    abandonment_level VARCHAR(30), 
    abandonment_confidence FLOAT, 
    abandonment_factors JSONB NOT NULL, 
    source VARCHAR(50) NOT NULL, 
    fetched_at TIMESTAMP WITH TIME ZONE, 
    raw JSONB NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(cell_id) REFERENCES exploration_cells (id) ON DELETE SET NULL, 
    FOREIGN KEY(municipality_id) REFERENCES municipalities (id)
);

CREATE INDEX idx_parcels_centroid ON parcels USING gist (centroid);

CREATE INDEX idx_parcels_geom ON parcels USING gist (geom);

CREATE INDEX ix_parcels_abandonment_level ON parcels (abandonment_level);

CREATE INDEX ix_parcels_abandonment_score ON parcels (abandonment_score);

CREATE UNIQUE INDEX ix_parcels_cadastral_ref ON parcels (cadastral_ref);

CREATE INDEX ix_parcels_cell_id ON parcels (cell_id);

CREATE INDEX ix_parcels_is_residential ON parcels (is_residential);

CREATE INDEX ix_parcels_municipality_id ON parcels (municipality_id);

CREATE INDEX ix_parcels_process_status ON parcels (process_status);

CREATE TABLE buildings (
    id UUID NOT NULL, 
    parcel_id UUID, 
    cadastral_ref VARCHAR(14), 
    inspire_id VARCHAR(80) NOT NULL, 
    condition_of_construction VARCHAR(30), 
    year_built INTEGER, 
    current_use VARCHAR(60), 
    n_dwellings INTEGER, 
    n_building_units INTEGER, 
    floors_above_ground INTEGER, 
    official_area_m2 FLOAT, 
    geom geometry(MULTIPOLYGON,4326), 
    source VARCHAR(50) NOT NULL, 
    fetched_at TIMESTAMP WITH TIME ZONE, 
    raw JSONB NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(parcel_id) REFERENCES parcels (id) ON DELETE CASCADE, 
    UNIQUE (inspire_id)
);

CREATE INDEX idx_buildings_geom ON buildings USING gist (geom);

CREATE INDEX ix_buildings_cadastral_ref ON buildings (cadastral_ref);

CREATE INDEX ix_buildings_parcel_id ON buildings (parcel_id);

CREATE TABLE properties (
    id UUID NOT NULL, 
    cadastral_ref20 VARCHAR(20) NOT NULL, 
    cadastral_ref14 VARCHAR(14) NOT NULL, 
    parcel_id UUID, 
    property_class VARCHAR(5), 
    address TEXT, 
    block VARCHAR(10), 
    stair VARCHAR(10), 
    floor VARCHAR(10), 
    door VARCHAR(10), 
    postal_code VARCHAR(5), 
    use VARCHAR(100), 
    built_area_m2 FLOAT, 
    participation_pct FLOAT, 
    year_built INTEGER, 
    constructions JSONB NOT NULL, 
    source VARCHAR(50) NOT NULL, 
    fetched_at TIMESTAMP WITH TIME ZONE, 
    raw JSONB NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(parcel_id) REFERENCES parcels (id) ON DELETE SET NULL
);

CREATE INDEX ix_properties_cadastral_ref14 ON properties (cadastral_ref14);

CREATE UNIQUE INDEX ix_properties_cadastral_ref20 ON properties (cadastral_ref20);

CREATE INDEX ix_properties_parcel_id ON properties (parcel_id);

CREATE TABLE cases (
    id UUID NOT NULL, 
    code VARCHAR(30) NOT NULL, 
    title VARCHAR(300) NOT NULL, 
    parcel_id UUID, 
    property_id UUID, 
    municipality_id UUID, 
    stage_id UUID NOT NULL, 
    origin VARCHAR(30) NOT NULL, 
    owner_status VARCHAR(50) NOT NULL, 
    succession_status VARCHAR(50) NOT NULL, 
    registry_status VARCHAR(100), 
    conservation_state VARCHAR(100), 
    abandonment_score FLOAT, 
    abandonment_level VARCHAR(30), 
    abandonment_confidence FLOAT, 
    legal_complexity_score FLOAT, 
    commercial_score FLOAT, 
    research_score FLOAT, 
    priority INTEGER NOT NULL, 
    estimated_price NUMERIC(14, 2), 
    asking_price NUMERIC(14, 2), 
    offer_price NUMERIC(14, 2), 
    negotiated_price NUMERIC(14, 2), 
    rehab_cost NUMERIC(14, 2), 
    potential_value NUMERIC(14, 2), 
    acquisition_costs NUMERIC(14, 2), 
    contact_person VARCHAR(300), 
    contact_channel VARCHAR(100), 
    contact_status VARCHAR(50), 
    last_contact_at DATE, 
    next_followup_at DATE, 
    contact_result TEXT, 
    next_action VARCHAR(300), 
    cover_attachment_id UUID, 
    created_by UUID, 
    assigned_to UUID, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assigned_to) REFERENCES users (id), 
    FOREIGN KEY(created_by) REFERENCES users (id), 
    FOREIGN KEY(municipality_id) REFERENCES municipalities (id), 
    FOREIGN KEY(parcel_id) REFERENCES parcels (id) ON DELETE SET NULL, 
    FOREIGN KEY(property_id) REFERENCES properties (id) ON DELETE SET NULL, 
    FOREIGN KEY(stage_id) REFERENCES pipeline_stages (id)
);

CREATE UNIQUE INDEX ix_cases_code ON cases (code);

CREATE INDEX ix_cases_municipality_id ON cases (municipality_id);

CREATE INDEX ix_cases_next_followup_at ON cases (next_followup_at);

CREATE INDEX ix_cases_parcel_id ON cases (parcel_id);

CREATE INDEX ix_cases_property_id ON cases (property_id);

CREATE INDEX ix_cases_stage_id ON cases (stage_id);

CREATE TABLE activity_log (
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    actor_id UUID, 
    actor_label VARCHAR(200), 
    case_id UUID, 
    entity_type VARCHAR(50) NOT NULL, 
    entity_id VARCHAR(64), 
    action VARCHAR(50) NOT NULL, 
    summary TEXT NOT NULL, 
    data JSONB NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(actor_id) REFERENCES users (id), 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE
);

CREATE INDEX ix_activity_log_case_id ON activity_log (case_id);

CREATE INDEX ix_activity_log_created_at ON activity_log (created_at);

CREATE TABLE attachments (
    id UUID NOT NULL, 
    case_id UUID, 
    parcel_id UUID, 
    kind VARCHAR(20) NOT NULL, 
    filename VARCHAR(300) NOT NULL, 
    content_type VARCHAR(100) NOT NULL, 
    size_bytes INTEGER NOT NULL, 
    sha256 VARCHAR(64) NOT NULL, 
    storage_key VARCHAR(500) NOT NULL, 
    caption TEXT, 
    taken_at TIMESTAMP WITH TIME ZONE, 
    is_sensitive BOOLEAN NOT NULL, 
    uploaded_by UUID, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE, 
    FOREIGN KEY(parcel_id) REFERENCES parcels (id) ON DELETE SET NULL, 
    FOREIGN KEY(uploaded_by) REFERENCES users (id)
);

CREATE INDEX ix_attachments_case_id ON attachments (case_id);

CREATE INDEX ix_attachments_parcel_id ON attachments (parcel_id);

CREATE TABLE contact_leads (
    id UUID NOT NULL, 
    case_id UUID NOT NULL, 
    person_id UUID, 
    related_name VARCHAR(300) NOT NULL, 
    source_key VARCHAR(50) NOT NULL, 
    url VARCHAR(2000), 
    consulted_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    match_reason TEXT NOT NULL, 
    confidence FLOAT, 
    channel VARCHAR(50), 
    value VARCHAR(500), 
    validation_status VARCHAR(30) NOT NULL, 
    legal_basis TEXT NOT NULL, 
    ai_summary TEXT, 
    created_by UUID, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE, 
    FOREIGN KEY(created_by) REFERENCES users (id), 
    FOREIGN KEY(person_id) REFERENCES persons (id) ON DELETE SET NULL
);

CREATE INDEX ix_contact_leads_case_id ON contact_leads (case_id);

CREATE TABLE cost_entries (
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    category VARCHAR(40) NOT NULL, 
    provider VARCHAR(100) NOT NULL, 
    amount_eur NUMERIC(12, 4) NOT NULL, 
    units FLOAT, 
    unit_label VARCHAR(50), 
    estimated BOOLEAN NOT NULL, 
    description TEXT, 
    case_id UUID, 
    job_run_id UUID, 
    PRIMARY KEY (id), 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE SET NULL, 
    FOREIGN KEY(job_run_id) REFERENCES job_runs (id) ON DELETE SET NULL
);

CREATE INDEX ix_cost_entries_category ON cost_entries (category);

CREATE INDEX ix_cost_entries_created_at ON cost_entries (created_at);

CREATE TABLE deals (
    id UUID NOT NULL, 
    case_id UUID NOT NULL, 
    kind VARCHAR(30) NOT NULL, 
    amount NUMERIC(14, 2), 
    deal_date DATE, 
    status VARCHAR(30) NOT NULL, 
    notes TEXT, 
    created_by UUID, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE, 
    FOREIGN KEY(created_by) REFERENCES users (id)
);

CREATE INDEX ix_deals_case_id ON deals (case_id);

CREATE TABLE notes (
    id UUID NOT NULL, 
    case_id UUID NOT NULL, 
    author_id UUID, 
    kind VARCHAR(30) NOT NULL, 
    body TEXT NOT NULL, 
    link_url VARCHAR(1000), 
    pinned BOOLEAN NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(author_id) REFERENCES users (id), 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE
);

CREATE INDEX ix_notes_case_id ON notes (case_id);

CREATE TABLE successions (
    id UUID NOT NULL, 
    case_id UUID NOT NULL, 
    deceased_person_id UUID, 
    status VARCHAR(40) NOT NULL, 
    evidence_level VARCHAR(20) NOT NULL, 
    death_certificate_obtained BOOLEAN NOT NULL, 
    last_will_certificate_obtained BOOLEAN NOT NULL, 
    heirs_declaration BOOLEAN NOT NULL, 
    notary VARCHAR(300), 
    notes TEXT, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE, 
    FOREIGN KEY(deceased_person_id) REFERENCES persons (id) ON DELETE SET NULL
);

CREATE INDEX ix_successions_case_id ON successions (case_id);

CREATE TABLE case_parties (
    id UUID NOT NULL, 
    case_id UUID NOT NULL, 
    person_id UUID NOT NULL, 
    role VARCHAR(40) NOT NULL, 
    evidence_level VARCHAR(20) NOT NULL, 
    source_note TEXT NOT NULL, 
    attachment_id UUID, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(attachment_id) REFERENCES attachments (id) ON DELETE SET NULL, 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE, 
    FOREIGN KEY(person_id) REFERENCES persons (id) ON DELETE CASCADE
);

CREATE INDEX ix_case_parties_case_id ON case_parties (case_id);

CREATE INDEX ix_case_parties_person_id ON case_parties (person_id);

CREATE TABLE evidences (
    id UUID NOT NULL, 
    case_id UUID, 
    parcel_id UUID, 
    kind VARCHAR(40) NOT NULL, 
    source_key VARCHAR(50) NOT NULL, 
    url VARCHAR(2000), 
    attachment_id UUID, 
    observed_at TIMESTAMP WITH TIME ZONE, 
    summary TEXT NOT NULL, 
    data JSONB NOT NULL, 
    evidence_level VARCHAR(20) NOT NULL, 
    confidence FLOAT, 
    reviewed BOOLEAN NOT NULL, 
    reviewed_by UUID, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(attachment_id) REFERENCES attachments (id) ON DELETE SET NULL, 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE, 
    FOREIGN KEY(parcel_id) REFERENCES parcels (id) ON DELETE CASCADE, 
    FOREIGN KEY(reviewed_by) REFERENCES users (id)
);

CREATE INDEX ix_evidences_case_id ON evidences (case_id);

CREATE INDEX ix_evidences_parcel_id ON evidences (parcel_id);

CREATE TABLE legal_tasks (
    id UUID NOT NULL, 
    case_id UUID, 
    kind VARCHAR(40) NOT NULL, 
    title VARCHAR(300) NOT NULL, 
    status VARCHAR(30) NOT NULL, 
    instructions TEXT NOT NULL, 
    legal_basis TEXT, 
    official_url VARCHAR(1000), 
    cost_estimate_eur NUMERIC(10, 2), 
    due_date DATE, 
    result TEXT, 
    attachment_id UUID, 
    created_by UUID, 
    assigned_to UUID, 
    completed_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assigned_to) REFERENCES users (id), 
    FOREIGN KEY(attachment_id) REFERENCES attachments (id) ON DELETE SET NULL, 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE CASCADE, 
    FOREIGN KEY(created_by) REFERENCES users (id)
);

CREATE INDEX ix_legal_tasks_case_id ON legal_tasks (case_id);

CREATE INDEX ix_legal_tasks_kind ON legal_tasks (kind);

CREATE INDEX ix_legal_tasks_status ON legal_tasks (status);

CREATE TABLE registry_estates (
    id UUID NOT NULL, 
    property_id UUID, 
    parcel_id UUID, 
    registry_office VARCHAR(200), 
    finca_number VARCHAR(50), 
    idufir_cru VARCHAR(30), 
    last_registry_check DATE, 
    registry_status_notes TEXT, 
    attachment_id UUID, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(attachment_id) REFERENCES attachments (id) ON DELETE SET NULL, 
    FOREIGN KEY(parcel_id) REFERENCES parcels (id) ON DELETE SET NULL, 
    FOREIGN KEY(property_id) REFERENCES properties (id) ON DELETE SET NULL
);

CREATE INDEX ix_registry_estates_parcel_id ON registry_estates (parcel_id);

CREATE INDEX ix_registry_estates_property_id ON registry_estates (property_id);

CREATE TABLE ownerships (
    id UUID NOT NULL, 
    person_id UUID NOT NULL, 
    property_id UUID, 
    parcel_id UUID, 
    registry_estate_id UUID, 
    role VARCHAR(30) NOT NULL, 
    share_pct FLOAT, 
    source_key VARCHAR(50) NOT NULL, 
    source_detail TEXT, 
    consulted_at DATE, 
    result TEXT, 
    verification_status VARCHAR(30) NOT NULL, 
    attachment_id UUID, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(attachment_id) REFERENCES attachments (id) ON DELETE SET NULL, 
    FOREIGN KEY(parcel_id) REFERENCES parcels (id) ON DELETE CASCADE, 
    FOREIGN KEY(person_id) REFERENCES persons (id) ON DELETE CASCADE, 
    FOREIGN KEY(property_id) REFERENCES properties (id) ON DELETE CASCADE, 
    FOREIGN KEY(registry_estate_id) REFERENCES registry_estates (id) ON DELETE SET NULL
);

CREATE INDEX ix_ownerships_parcel_id ON ownerships (parcel_id);

CREATE INDEX ix_ownerships_person_id ON ownerships (person_id);

CREATE INDEX ix_ownerships_property_id ON ownerships (property_id);

INSERT INTO alembic_version (version_num) VALUES ('56bbb03d9d10') RETURNING alembic_version.version_num;

COMMIT;

