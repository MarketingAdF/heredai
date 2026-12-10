"""Personas y titularidades. Separadas de los inmuebles.

Reglas:
- Solo se registran personas obtenidas por vías legítimas (nota simple, documentación
  aportada, publicaciones oficiales). Campo legal_basis obligatorio.
- El NIF/DNI se guarda cifrado (Fernet) y nunca se devuelve en listados.
- Nunca se vinculan personas a inmuebles por coincidencia de nombre o apellidos.
"""
import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin

EVIDENCE_LEVELS = ("hecho_acreditado", "indicio", "hipotesis", "pendiente")

OWNER_STATUSES = (
    "titularidad_aparentemente_vigente",
    "titular_fallecido_acreditado",
    "indicios_fallecimiento_pendientes",
    "posible_sucesion",
    "herencia_en_tramitacion",
    "herencia_adjudicada",
    "varios_titulares",
    "titularidad_desconocida",
    "informacion_insuficiente",
)


class Person(TimestampMixin, Base):
    __tablename__ = "persons"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    kind: Mapped[str] = mapped_column(String(10), default="natural")  # natural | legal
    full_name: Mapped[str] = mapped_column(String(300), index=True)
    tax_id_enc: Mapped[str | None] = mapped_column(Text)  # cifrado
    life_status: Mapped[str] = mapped_column(String(40), default="desconocido")  # vivo|fallecido_acreditado|indicios_fallecimiento|desconocido
    life_status_evidence: Mapped[str] = mapped_column(String(20), default="pendiente")
    death_date: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)
    legal_basis: Mapped[str] = mapped_column(Text)  # base de legitimación del tratamiento
    source_description: Mapped[str] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RegistryEstate(TimestampMixin, Base):
    """Finca registral (Registro de la Propiedad)."""

    __tablename__ = "registry_estates"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    property_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("properties.id", ondelete="SET NULL"), index=True)
    parcel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("parcels.id", ondelete="SET NULL"), index=True)
    registry_office: Mapped[str | None] = mapped_column(String(200))
    finca_number: Mapped[str | None] = mapped_column(String(50))
    idufir_cru: Mapped[str | None] = mapped_column(String(30))
    last_registry_check: Mapped[date | None] = mapped_column(Date)
    registry_status_notes: Mapped[str | None] = mapped_column(Text)
    attachment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("attachments.id", ondelete="SET NULL"))


class Ownership(TimestampMixin, Base):
    """Titularidad: N:M entre personas y bienes, siempre con fuente y verificación."""

    __tablename__ = "ownerships"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    person_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("persons.id", ondelete="CASCADE"), index=True)
    property_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("properties.id", ondelete="CASCADE"), index=True)
    parcel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("parcels.id", ondelete="CASCADE"), index=True)
    registry_estate_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("registry_estates.id", ondelete="SET NULL"))
    role: Mapped[str] = mapped_column(String(30), default="titular")  # titular|cotitular|usufructuario|nudo_propietario
    share_pct: Mapped[float | None] = mapped_column(Float)
    source_key: Mapped[str] = mapped_column(String(50))  # nota_simple | documentacion_aportada | ...
    source_detail: Mapped[str | None] = mapped_column(Text)
    consulted_at: Mapped[date | None] = mapped_column(Date)
    result: Mapped[str | None] = mapped_column(Text)
    verification_status: Mapped[str] = mapped_column(String(30), default="sin_verificar")
    attachment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("attachments.id", ondelete="SET NULL"))
