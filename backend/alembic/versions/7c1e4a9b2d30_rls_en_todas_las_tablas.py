"""RLS en todas las tablas (cierre de la API pública de Supabase)

Supabase publica las tablas del esquema de la aplicación en su API REST. Con RLS
activado y sin políticas, esa API no puede leer ni escribir nada. El backend se
conecta como propietario de las tablas, y el propietario no está sujeto a RLS
(no se usa FORCE ROW LEVEL SECURITY), así que la aplicación no cambia.
En un PostgreSQL propio (Docker, pruebas) no tiene ningún efecto visible.

Regla para migraciones futuras: toda tabla nueva debe activar RLS en la misma
migración (op.execute("ALTER TABLE ... ENABLE ROW LEVEL SECURITY")).

Revision ID: 7c1e4a9b2d30
Revises: 56bbb03d9d10
Create Date: 2026-12-10 16:30:00

"""
from typing import Sequence, Union

from alembic import op

revision: str = "7c1e4a9b2d30"
down_revision: Union[str, Sequence[str], None] = "56bbb03d9d10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# spatial_ref_sys pertenece a PostGIS (en Supabase, a otro rol): no se toca.
# Sin el carácter «%» (format('%I')): Alembic lo duplica al generar el SQL offline
# de docs/SUPABASE.md y el bloque dejaría de funcionar al pegarlo en Supabase.
_SQL = """
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> 'spatial_ref_sys'
  LOOP
    EXECUTE 'ALTER TABLE ' || quote_ident(current_schema()) || '.' || quote_ident(t.tablename)
         || ' {accion} ROW LEVEL SECURITY';
  END LOOP;
END $$
"""


def upgrade() -> None:
    op.execute(_SQL.format(accion="ENABLE"))


def downgrade() -> None:
    op.execute(_SQL.format(accion="DISABLE"))
