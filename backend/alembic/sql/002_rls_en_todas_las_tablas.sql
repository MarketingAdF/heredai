BEGIN;

-- Running upgrade 56bbb03d9d10 -> 7c1e4a9b2d30

DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> 'spatial_ref_sys'
  LOOP
    EXECUTE 'ALTER TABLE ' || quote_ident(current_schema()) || '.' || quote_ident(t.tablename)
         || ' ENABLE ROW LEVEL SECURITY';
  END LOOP;
END $$;

UPDATE alembic_version SET version_num='7c1e4a9b2d30' WHERE alembic_version.version_num = '56bbb03d9d10';

COMMIT;

