import uuid
from datetime import datetime

from geoalchemy2 import Geometry
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin

# Estados de cobertura de datos (distintos de la cobertura cartográfica, que es nacional)
COVERAGE_STATES = ("available", "foral_pendiente", "pending", "processing", "processed", "with_opportunities")


class Municipality(TimestampMixin, Base):
    __tablename__ = "municipalities"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    ine_code: Mapped[str] = mapped_column(String(5), unique=True, index=True)
    national_code: Mapped[str | None] = mapped_column(String(11), unique=True)  # código IGN BDDAE
    name: Mapped[str] = mapped_column(String(200), index=True)
    province_code: Mapped[str] = mapped_column(String(2), index=True)
    province_name: Mapped[str | None] = mapped_column(String(100))
    ccaa_code: Mapped[str | None] = mapped_column(String(2), index=True)
    ccaa_name: Mapped[str | None] = mapped_column(String(100))
    # comun | foral_navarra | foral_araba | foral_bizkaia | foral_gipuzkoa
    cadastre_regime: Mapped[str] = mapped_column(String(20), default="comun")
    cadastre_code: Mapped[str | None] = mapped_column(String(10))  # código DGC (≠ INE)
    geom = mapped_column(Geometry("MULTIPOLYGON", srid=4326, spatial_index=True), nullable=True)
    geom_simplified = mapped_column(Geometry("MULTIPOLYGON", srid=4326, spatial_index=True), nullable=True)
    center = mapped_column(Geometry("POINT", srid=4326), nullable=True)
    center_source: Mapped[str | None] = mapped_column(String(50))
    coverage_status: Mapped[str] = mapped_column(String(20), default="available", index=True)
    research_active: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    priority: Mapped[int] = mapped_column(Integer, default=0)
    ring_width_m: Mapped[int] = mapped_column(Integer, default=300)
    sectors_per_ring: Mapped[int] = mapped_column(Integer, default=8)
    stats: Mapped[dict] = mapped_column(JSONB, default=dict)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    boundary_source: Mapped[str | None] = mapped_column(String(100))


class ExplorationCell(TimestampMixin, Base):
    """Celda de exploración: intersección anillo × sector × término municipal."""

    __tablename__ = "exploration_cells"
    __table_args__ = (UniqueConstraint("municipality_id", "ring", "sector", name="uq_cell_ring_sector"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    municipality_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("municipalities.id", ondelete="CASCADE"), index=True)
    ring: Mapped[int] = mapped_column(Integer)
    sector: Mapped[int] = mapped_column(Integer)
    order_index: Mapped[int] = mapped_column(Integer, index=True)
    priority_override: Mapped[int | None] = mapped_column(Integer)  # menor = antes
    geom = mapped_column(Geometry("MULTIPOLYGON", srid=4326, spatial_index=True))
    center = mapped_column(Geometry("POINT", srid=4326))
    area_m2: Mapped[float] = mapped_column(Float, default=0)
    # pending | processing | done | error | skipped
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    parcels_found: Mapped[int] = mapped_column(Integer, default=0)
    parcels_residential: Mapped[int] = mapped_column(Integer, default=0)
    parcels_discarded: Mapped[int] = mapped_column(Integer, default=0)
    candidates: Mapped[int] = mapped_column(Integer, default=0)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_s: Mapped[float | None] = mapped_column(Float)
