BEGIN;

-- Running upgrade 7c1e4a9b2d30 -> fd72663e1b7c

CREATE TABLE notice_scan_days (
    source VARCHAR(20) NOT NULL, 
    day DATE NOT NULL, 
    scanned_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    published BOOLEAN NOT NULL, 
    found INTEGER NOT NULL, 
    PRIMARY KEY (source, day)
);

CREATE TABLE official_notices (
    id UUID NOT NULL, 
    source VARCHAR(20) NOT NULL, 
    external_id VARCHAR(40) NOT NULL, 
    pub_date DATE NOT NULL, 
    kind VARCHAR(30) NOT NULL, 
    phase VARCHAR(30), 
    title TEXT NOT NULL, 
    organism VARCHAR(300), 
    province VARCHAR(100), 
    url_html VARCHAR(300) NOT NULL, 
    url_pdf VARCHAR(300), 
    data JSONB NOT NULL, 
    matches JSONB NOT NULL, 
    in_active_zone BOOLEAN NOT NULL, 
    status VARCHAR(20) NOT NULL, 
    case_id UUID, 
    reviewed_by VARCHAR(200), 
    reviewed_at TIMESTAMP WITH TIME ZONE, 
    review_note TEXT, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(case_id) REFERENCES cases (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX ix_official_notices_external_id ON official_notices (external_id);

CREATE INDEX ix_official_notices_in_active_zone ON official_notices (in_active_zone);

CREATE INDEX ix_official_notices_kind ON official_notices (kind);

CREATE INDEX ix_official_notices_province ON official_notices (province);

CREATE INDEX ix_official_notices_pub_date ON official_notices (pub_date);

CREATE INDEX ix_official_notices_status ON official_notices (status);

ALTER TABLE notice_scan_days ENABLE ROW LEVEL SECURITY;

ALTER TABLE official_notices ENABLE ROW LEVEL SECURITY;

UPDATE alembic_version SET version_num='fd72663e1b7c' WHERE alembic_version.version_num = '7c1e4a9b2d30';

COMMIT;

