"""CRM inmobiliario: expedientes, notas, adjuntos, evidencias, contactos, operaciones."""
import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, utcnow

DEFAULT_STAGES = [
    ("detectado", "Detectado", "#94a3b8", False),
    ("pendiente_investigar", "Pendiente de investigar", "#a1a1aa", False),
    ("catastro_comprobado", "Catastro comprobado", "#60a5fa", False),
    ("titularidad_pendiente", "Titularidad pendiente", "#818cf8", False),
    ("propietario_identificado", "Propietario identificado", "#a78bfa", False),
    ("sucesion_pendiente", "Sucesión pendiente de verificar", "#c084fc", False),
    ("contacto_pendiente", "Contacto pendiente", "#f472b6", False),
    ("primer_contacto", "Primer contacto realizado", "#fb7185", False),
    ("en_conversacion", "En conversación", "#fb923c", False),
    ("interesado_vender", "Interesado en vender", "#f59e0b", False),
    ("no_interesado", "No interesado", "#78716c", True),
    ("visita_pendiente", "Visita pendiente", "#facc15", False),
    ("oferta_realizada", "Oferta realizada", "#a3e635", False),
    ("negociacion", "Negociación", "#4ade80", False),
    ("comprado", "Comprado", "#10b981", True),
    ("descartado", "Descartado", "#52525b", True),
]


class PipelineStage(TimestampMixin, Base):
    __tablename__ = "pipeline_stages"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    key: Mapped[str] = mapped_column(String(50), unique=True)
    label: Mapped[str] = mapped_column(String(100))
    position: Mapped[int] = mapped_column(Integer, default=0)
    color: Mapped[str] = mapped_column(String(20), default="#94a3b8")
    is_terminal: Mapped[bool] = mapped_column(Boolean, default=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Case(TimestampMixin, Base):
    """Expediente / oportunidad inmobiliaria."""

    __tablename__ = "cases"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(300))
    parcel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("parcels.id", ondelete="SET NULL"), index=True)
    property_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("properties.id", ondelete="SET NULL"), index=True)
    municipality_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("municipalities.id"), index=True)
    stage_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("pipeline_stages.id"), index=True)
    origin: Mapped[str] = mapped_column(String(30), default="manual")  # manual | rastreo_automatico
    # Situación jurídica (nunca conclusiones automáticas)
    owner_status: Mapped[str] = mapped_column(String(50), default="titularidad_desconocida")
    succession_status: Mapped[str] = mapped_column(String(50), default="sin_informacion")
    registry_status: Mapped[str | None] = mapped_column(String(100))
    conservation_state: Mapped[str | None] = mapped_column(String(100))
    # Tres índices separados
    abandonment_score: Mapped[float | None] = mapped_column(Float)
    abandonment_level: Mapped[str | None] = mapped_column(String(30))
    abandonment_confidence: Mapped[float | None] = mapped_column(Float)
    legal_complexity_score: Mapped[float | None] = mapped_column(Float)
    commercial_score: Mapped[float | None] = mapped_column(Float)
    research_score: Mapped[float | None] = mapped_column(Float)
    priority: Mapped[int] = mapped_column(Integer, default=0)
    # Datos comerciales (EUR)
    estimated_price: Mapped[float | None] = mapped_column(Numeric(14, 2))
    asking_price: Mapped[float | None] = mapped_column(Numeric(14, 2))
    offer_price: Mapped[float | None] = mapped_column(Numeric(14, 2))
    negotiated_price: Mapped[float | None] = mapped_column(Numeric(14, 2))
    rehab_cost: Mapped[float | None] = mapped_column(Numeric(14, 2))
    potential_value: Mapped[float | None] = mapped_column(Numeric(14, 2))
    acquisition_costs: Mapped[float | None] = mapped_column(Numeric(14, 2))
    # Contacto
    contact_person: Mapped[str | None] = mapped_column(String(300))
    contact_channel: Mapped[str | None] = mapped_column(String(100))
    contact_status: Mapped[str | None] = mapped_column(String(50))
    last_contact_at: Mapped[date | None] = mapped_column(Date)
    next_followup_at: Mapped[date | None] = mapped_column(Date, index=True)
    contact_result: Mapped[str | None] = mapped_column(Text)
    next_action: Mapped[str | None] = mapped_column(String(300))
    cover_attachment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("attachments.id", ondelete="SET NULL", use_alter=True))
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    assigned_to: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CaseParty(TimestampMixin, Base):
    """Persona relacionada con un expediente (titular, heredero, representante…)."""

    __tablename__ = "case_parties"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    person_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("persons.id", ondelete="CASCADE"), index=True)
    # titular|cotitular|posible_heredero|heredero_acreditado|representante|abogado|notario|administrador|otro
    role: Mapped[str] = mapped_column(String(40))
    evidence_level: Mapped[str] = mapped_column(String(20), default="pendiente")
    source_note: Mapped[str] = mapped_column(Text)
    attachment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("attachments.id", ondelete="SET NULL"))


class Succession(TimestampMixin, Base):
    __tablename__ = "successions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    deceased_person_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("persons.id", ondelete="SET NULL"))
    # sin_verificar | comunidad_hereditaria | en_tramitacion | adjudicada | yacente | desconocida
    status: Mapped[str] = mapped_column(String(40), default="sin_verificar")
    evidence_level: Mapped[str] = mapped_column(String(20), default="pendiente")
    death_certificate_obtained: Mapped[bool] = mapped_column(Boolean, default=False)
    last_will_certificate_obtained: Mapped[bool] = mapped_column(Boolean, default=False)
    heirs_declaration: Mapped[bool] = mapped_column(Boolean, default=False)
    notary: Mapped[str | None] = mapped_column(String(300))
    notes: Mapped[str | None] = mapped_column(Text)


class Attachment(TimestampMixin, Base):
    __tablename__ = "attachments"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    parcel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("parcels.id", ondelete="SET NULL"), index=True)
    kind: Mapped[str] = mapped_column(String(20))  # photo | document | audio
    filename: Mapped[str] = mapped_column(String(300))
    content_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64))
    storage_key: Mapped[str] = mapped_column(String(500))
    caption: Mapped[str | None] = mapped_column(Text)
    taken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_sensitive: Mapped[bool] = mapped_column(Boolean, default=False)
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Note(TimestampMixin, Base):
    __tablename__ = "notes"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str] = mapped_column(String(30), default="nota")  # nota|visita|llamada|observacion|enlace|transcripcion
    body: Mapped[str] = mapped_column(Text)
    link_url: Mapped[str | None] = mapped_column(String(1000))
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Evidence(TimestampMixin, Base):
    """Evidencia trazable: qué se observó, cuándo, con qué fuente y con qué nivel."""

    __tablename__ = "evidences"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    parcel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("parcels.id", ondelete="CASCADE"), index=True)
    # catastro_dato|estado_construccion|foto_fachada|ortofoto|ia_analisis|registro|web|visita|documento
    kind: Mapped[str] = mapped_column(String(40))
    source_key: Mapped[str] = mapped_column(String(50))
    url: Mapped[str | None] = mapped_column(String(2000))
    attachment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("attachments.id", ondelete="SET NULL"))
    observed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # fecha de la imagen/dato
    summary: Mapped[str] = mapped_column(Text)
    data: Mapped[dict] = mapped_column(JSONB, default=dict)
    evidence_level: Mapped[str] = mapped_column(String(20), default="indicio")
    confidence: Mapped[float | None] = mapped_column(Float)
    reviewed: Mapped[bool] = mapped_column(Boolean, default=False)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class ContactLead(TimestampMixin, Base):
    """Vía de contacto localizada en fuentes públicas. Requiere validación humana."""

    __tablename__ = "contact_leads"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    person_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("persons.id", ondelete="SET NULL"))
    related_name: Mapped[str] = mapped_column(String(300))
    source_key: Mapped[str] = mapped_column(String(50))
    url: Mapped[str | None] = mapped_column(String(2000))
    consulted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    match_reason: Mapped[str] = mapped_column(Text)
    confidence: Mapped[float | None] = mapped_column(Float)
    channel: Mapped[str | None] = mapped_column(String(50))  # profesional|representante|notificacion|publicado
    value: Mapped[str | None] = mapped_column(String(500))
    # identidad_confirmada | coincidencia_probable | no_confirmada | descartado
    validation_status: Mapped[str] = mapped_column(String(30), default="no_confirmada")
    legal_basis: Mapped[str] = mapped_column(Text)
    ai_summary: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class Deal(TimestampMixin, Base):
    """Operación comercial: ofertas, contraofertas, señales, compraventa."""

    __tablename__ = "deals"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(30))  # oferta|contraoferta|senal|compraventa
    amount: Mapped[float | None] = mapped_column(Numeric(14, 2))
    deal_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(30), default="abierta")  # abierta|aceptada|rechazada|cerrada
    notes: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class LegalTask(TimestampMixin, Base):
    """Cola de actuaciones que requieren acreditación o intervención humana."""

    __tablename__ = "legal_tasks"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    # nota_simple|certificado_defuncion|ultimas_voluntades|declaracion_herederos|consulta_notarial|
    # verificar_titularidad|contacto_representante|otra
    kind: Mapped[str] = mapped_column(String(40), index=True)
    title: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(30), default="pendiente", index=True)
    instructions: Mapped[str] = mapped_column(Text)
    legal_basis: Mapped[str | None] = mapped_column(Text)
    official_url: Mapped[str | None] = mapped_column(String(1000))
    cost_estimate_eur: Mapped[float | None] = mapped_column(Numeric(10, 2))
    due_date: Mapped[date | None] = mapped_column(Date)
    result: Mapped[str | None] = mapped_column(Text)
    attachment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("attachments.id", ondelete="SET NULL"))
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    assigned_to: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Activity(Base):
    """Historial cronológico y auditoría (trazabilidad)."""

    __tablename__ = "activity_log"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    actor_label: Mapped[str | None] = mapped_column(String(200))
    case_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    entity_type: Mapped[str] = mapped_column(String(50))
    entity_id: Mapped[str | None] = mapped_column(String(64))
    action: Mapped[str] = mapped_column(String(50))
    summary: Mapped[str] = mapped_column(Text)
    data: Mapped[dict] = mapped_column(JSONB, default=dict)
