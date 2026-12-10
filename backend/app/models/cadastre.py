"""Datos catastrales PÚBLICOS (no protegidos). Nunca se almacenan aquí titulares."""
import uuid
from datetime import datetime

from geoalchemy2 import Geometry
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin


class Parcel(TimestampMixin, Base):
    __tablename__ = "parcels"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    cadastral_ref: Mapped[str] = mapped_column(String(14), unique=True, index=True)  # RC parcela (14)
    municipality_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("municipalities.id"), index=True)
    cell_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("exploration_cells.id", ondelete="SET NULL"), index=True)
    inspire_local_id: Mapped[str | None] = mapped_column(String(50))
    label: Mapped[str | None] = mapped_column(String(50))
    area_m2: Mapped[float | None] = mapped_column(Float)
    geom = mapped_column(Geometry("MULTIPOLYGON", srid=4326, spatial_index=True), nullable=True)
    centroid = mapped_column(Geometry("POINT", srid=4326, spatial_index=True), nullable=True)
    address: Mapped[str | None] = mapped_column(Text)
    postal_code: Mapped[str | None] = mapped_column(String(5))
    province_name: Mapped[str | None] = mapped_column(String(100))
    municipality_name: Mapped[str | None] = mapped_column(String(200))
    land_use: Mapped[str | None] = mapped_column(String(100))
    is_residential: Mapped[bool | None] = mapped_column(Boolean, index=True)
    year_built: Mapped[int | None] = mapped_column(Integer)  # año más antiguo de las construcciones
    worst_condition: Mapped[str | None] = mapped_column(String(30))  # functional | declined | ruin
    n_buildings: Mapped[int | None] = mapped_column(Integer)
    n_dwellings: Mapped[int | None] = mapped_column(Integer)
    floors_max: Mapped[int | None] = mapped_column(Integer)
    built_area_m2: Mapped[float | None] = mapped_column(Float)
    # pending | processed | discarded | error
    process_status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    discard_reason: Mapped[str | None] = mapped_column(String(200))
    # Índice A (desuso de la vivienda) - separado del interés comercial
    abandonment_score: Mapped[float | None] = mapped_column(Float, index=True)
    abandonment_level: Mapped[str | None] = mapped_column(String(30), index=True)
    abandonment_confidence: Mapped[float | None] = mapped_column(Float)
    abandonment_factors: Mapped[list] = mapped_column(JSONB, default=list)
    source: Mapped[str] = mapped_column(String(50))
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    raw: Mapped[dict] = mapped_column(JSONB, default=dict)


class Building(TimestampMixin, Base):
    """Edificio INSPIRE (BU). conditionOfConstruction: functional / declined / ruin..."""

    __tablename__ = "buildings"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    parcel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("parcels.id", ondelete="CASCADE"), index=True)
    cadastral_ref: Mapped[str | None] = mapped_column(String(14), index=True)
    inspire_id: Mapped[str] = mapped_column(String(80), unique=True)
    condition_of_construction: Mapped[str | None] = mapped_column(String(30))
    year_built: Mapped[int | None] = mapped_column(Integer)
    current_use: Mapped[str | None] = mapped_column(String(60))
    n_dwellings: Mapped[int | None] = mapped_column(Integer)
    n_building_units: Mapped[int | None] = mapped_column(Integer)
    floors_above_ground: Mapped[int | None] = mapped_column(Integer)
    official_area_m2: Mapped[float | None] = mapped_column(Float)
    geom = mapped_column(Geometry("MULTIPOLYGON", srid=4326, spatial_index=True), nullable=True)
    source: Mapped[str] = mapped_column(String(50))
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    raw: Mapped[dict] = mapped_column(JSONB, default=dict)


class Property(TimestampMixin, Base):
    """Inmueble (bien inmueble catastral, RC de 20 caracteres). Datos no protegidos."""

    __tablename__ = "properties"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    cadastral_ref20: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    cadastral_ref14: Mapped[str] = mapped_column(String(14), index=True)
    parcel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("parcels.id", ondelete="SET NULL"), index=True)
    property_class: Mapped[str | None] = mapped_column(String(5))  # UR / RU / BICE
    address: Mapped[str | None] = mapped_column(Text)
    block: Mapped[str | None] = mapped_column(String(10))
    stair: Mapped[str | None] = mapped_column(String(10))
    floor: Mapped[str | None] = mapped_column(String(10))
    door: Mapped[str | None] = mapped_column(String(10))
    postal_code: Mapped[str | None] = mapped_column(String(5))
    use: Mapped[str | None] = mapped_column(String(100))
    built_area_m2: Mapped[float | None] = mapped_column(Float)
    participation_pct: Mapped[float | None] = mapped_column(Float)
    year_built: Mapped[int | None] = mapped_column(Integer)
    constructions: Mapped[list] = mapped_column(JSONB, default=list)
    source: Mapped[str] = mapped_column(String(50))
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    raw: Mapped[dict] = mapped_column(JSONB, default=dict)
