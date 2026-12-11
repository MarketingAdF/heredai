"""Anuncios oficiales publicados (BOE) relevantes para viviendas en desuso.

Solo se guardan los datos que el propio anuncio publica para su finalidad legal (llamamiento a
posibles herederos o interesados) y los imprescindibles para localizar el inmueble: el enlace
oficial, el tipo de procedimiento, el expediente, el causante fallecido, el lugar y la fecha de
fallecimiento, el último domicilio y los bienes descritos. No se copia el texto completo (que puede
nombrar a terceros vivos) ni números de identificación: el texto se consulta en el BOE.
"""
import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin, utcnow

NOTICE_KINDS = {
    "abintestato": "Herencia sin herederos conocidos (abintestato)",
    "investigacion": "Bien de titularidad desconocida (investigación patrimonial)",
    "herencia_yacente": "Herencia yacente / herederos desconocidos",
}
NOTICE_STATUS = ("nuevo", "revisado", "expediente", "descartado")


class OfficialNotice(TimestampMixin, Base):
    __tablename__ = "official_notices"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    source: Mapped[str] = mapped_column(String(20), default="boe")
    external_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)  # BOE-B-2026-40342
    pub_date: Mapped[date] = mapped_column(Date, index=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    phase: Mapped[str | None] = mapped_column(String(30))  # incoacion | caducidad | resolucion | otro
    title: Mapped[str] = mapped_column(Text)
    organism: Mapped[str | None] = mapped_column(String(300))
    province: Mapped[str | None] = mapped_column(String(100), index=True)
    url_html: Mapped[str] = mapped_column(String(300))
    url_pdf: Mapped[str | None] = mapped_column(String(300))
    # Campos publicados en el anuncio (ver docstring): expediente, causante, fallecimiento,
    # ultimo_domicilio, bienes[], referencias_catastrales[]
    data: Mapped[dict] = mapped_column(JSONB, default=dict)
    # Localización de los bienes: [{texto, rc, parcel_id, lon, lat, metodo}]
    matches: Mapped[list] = mapped_column(JSONB, default=list)
    in_active_zone: Mapped[bool] = mapped_column(default=False, index=True)
    status: Mapped[str] = mapped_column(String(20), default="nuevo", index=True)
    case_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("cases.id", ondelete="SET NULL"))
    reviewed_by: Mapped[str | None] = mapped_column(String(200))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(Text)


class NoticeScanDay(Base):
    """Días del BOE ya revisados (para avanzar hacia atrás sin repetir consultas)."""

    __tablename__ = "notice_scan_days"

    source: Mapped[str] = mapped_column(String(20), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    scanned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    published: Mapped[bool] = mapped_column(default=True)  # False: ese día no hubo BOE
    found: Mapped[int] = mapped_column(Integer, default=0)
