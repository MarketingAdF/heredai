"""Anuncios oficiales (BOE): herencias sin herederos conocidos, herencias yacentes y bienes de
titularidad desconocida. Revisión humana y apertura de expediente sobre el inmueble localizado."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require
from app.connectors.base import QueryContext
from app.core.db import get_db
from app.core.territory_codes import PROVINCES
from app.models import Case, Evidence, Note, Parcel, PipelineStage, User
from app.models.notices import NOTICE_KINDS, NoticeScanDay, OfficialNotice
from app.services import audit, cadastre_service, crawler, notices
from app.services.case_service import recompute_case_scores

router = APIRouter(prefix="/api", tags=["anuncios oficiales"])


def notice_dict(n: OfficialNotice) -> dict:
    return {
        "id": str(n.id),
        "external_id": n.external_id,
        "pub_date": n.pub_date.isoformat(),
        "kind": n.kind,
        "kind_label": NOTICE_KINDS.get(n.kind, n.kind),
        "phase": n.phase,
        "title": n.title,
        "organism": n.organism,
        "province": n.province,
        "province_name": PROVINCES.get(n.province or "", (None,))[0],
        "url_html": n.url_html,
        "url_pdf": n.url_pdf,
        "data": n.data,
        "matches": n.matches,
        "in_active_zone": n.in_active_zone,
        "status": n.status,
        "case_id": str(n.case_id) if n.case_id else None,
        "reviewed_by": n.reviewed_by,
        "reviewed_at": n.reviewed_at.isoformat() if n.reviewed_at else None,
        "review_note": n.review_note,
    }


@router.get("/notices")
def list_notices(
    kind: str | None = None,
    status: str | None = None,
    zone: Literal["activas", "todas"] = "todas",
    province: str | None = None,
    urbanas: bool = False,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    _: User = Depends(current_user),
):
    conds = []
    if kind:
        conds.append(OfficialNotice.kind == kind)
    if status:
        conds.append(OfficialNotice.status == status)
    else:
        conds.append(OfficialNotice.status != "descartado")
    if zone == "activas":
        conds.append(OfficialNotice.in_active_zone.is_(True))
    if province:
        conds.append(OfficialNotice.province == province)
    if q and q.strip():
        like = f"%{q.strip()}%"
        conds.append(or_(OfficialNotice.title.ilike(like), OfficialNotice.external_id.ilike(like), OfficialNotice.data["causante"].astext.ilike(like), OfficialNotice.data["bienes"].astext.ilike(like)))
    base = select(OfficialNotice).where(*conds)
    rows = db.scalars(base.order_by(OfficialNotice.pub_date.desc(), OfficialNotice.external_id.desc())).all()
    if urbanas:  # con algún inmueble urbano localizado o descrito como urbano
        rows = [n for n in rows if any(m.get("rc") and not m.get("rustica") for m in n.matches or [])]
    total = len(rows)
    rows = rows[max(0, offset): max(0, offset) + max(1, min(200, limit))]
    counts = dict(db.execute(select(OfficialNotice.kind, func.count()).where(OfficialNotice.status != "descartado").group_by(OfficialNotice.kind)).all())
    active = db.scalar(select(func.count()).select_from(OfficialNotice).where(OfficialNotice.in_active_zone.is_(True), OfficialNotice.status != "descartado")) or 0
    first = db.scalar(select(func.min(NoticeScanDay.day)).where(NoticeScanDay.source == "boe"))
    last = db.scalar(select(func.max(NoticeScanDay.scanned_at)).where(NoticeScanDay.source == "boe"))
    days = db.scalar(select(func.count()).select_from(NoticeScanDay).where(NoticeScanDay.source == "boe")) or 0
    return {
        "total": total,
        "items": [notice_dict(n) for n in rows],
        "counts": counts,
        "active_zone_count": active,
        "kinds": NOTICE_KINDS,
        "coverage": {"desde": first.isoformat() if first else None, "dias_revisados": days, "ultima_revision": last.isoformat() if last else None},
    }


class ReviewBody(BaseModel):
    status: Literal["nuevo", "revisado", "descartado"]
    note: str | None = None


@router.patch("/notices/{notice_id}")
def review_notice(notice_id: uuid.UUID, body: ReviewBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    n = db.get(OfficialNotice, notice_id)
    if not n:
        raise HTTPException(404)
    n.status, n.review_note = body.status, body.note
    n.reviewed_by, n.reviewed_at = user.email, datetime.now(timezone.utc)
    audit.record(db, action="revisar", entity_type="official_notice", entity_id=n.id, actor=user, summary=f"{n.external_id}: {body.status}")
    db.commit()
    return notice_dict(n)


@router.post("/notices/{notice_id}/locate")
def relocate(notice_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    """Repite la localización de los inmuebles (p. ej. si el Catastro no respondió)."""
    n = db.get(OfficialNotice, notice_id)
    if not n:
        raise HTTPException(404)
    notices.locate(db, n, QueryContext(actor=user.email, purpose="anuncio_oficial:localizar"))
    db.commit()
    return notice_dict(n)


@router.post("/notices/reprocess")
def reprocess_all(db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    """Relee todos los anuncios guardados con la versión actual del lector (puede tardar minutos)."""
    return notices.reprocess(db, QueryContext(actor=user.email, purpose="anuncio_oficial:releer"))


class CaseBody(BaseModel):
    match_index: int


@router.post("/notices/{notice_id}/case")
def case_from_notice(notice_id: uuid.UUID, body: CaseBody, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    """Abre (o enlaza) el expediente del inmueble localizado y deja el anuncio como evidencia."""
    n = db.get(OfficialNotice, notice_id)
    if not n:
        raise HTTPException(404)
    if not (0 <= body.match_index < len(n.matches or [])):
        raise HTTPException(422, "Inmueble no válido")
    m = n.matches[body.match_index]
    if not m.get("rc"):
        raise HTTPException(422, "Este inmueble no tiene referencia catastral localizada: hay que identificarlo a mano")
    if m.get("rustica"):
        raise HTTPException(422, "Heredai solo gestiona viviendas: es una finca rústica")
    p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == m["rc"])) or cadastre_service.ensure_parcel_stub(db, m["rc"], m.get("lon"), m.get("lat"), "boe", m.get("address"))
    if p.is_residential is False:
        raise HTTPException(422, "Heredai solo gestiona viviendas: el Catastro registra esta parcela con uso no residencial")
    created = False
    c = db.scalar(select(Case).where(Case.parcel_id == p.id, Case.deleted_at.is_(None)))
    if c is None:
        stage = db.scalar(select(PipelineStage).where(PipelineStage.key == "titularidad_pendiente")) or db.scalar(select(PipelineStage).where(PipelineStage.key == "detectado"))
        c = crawler.create_case_for_parcel(db, p, stage, origin="boe", created_by=user)
        created = True
    d = n.data or {}
    if n.kind == "abintestato":
        c.succession_status = "en_tramitacion"
    elif n.kind == "herencia_yacente":
        c.succession_status = "yacente"
    elif n.kind == "investigacion":
        c.owner_status = "titularidad_desconocida"
    published = m.get("metodo") == "referencia_publicada"
    lines = [f"Anuncio oficial {n.external_id} ({n.pub_date:%d/%m/%Y}): {NOTICE_KINDS.get(n.kind, n.kind)}."]
    if d.get("causante"):
        lines.append(f"Causante según el anuncio: {d['causante']}." + (f" Fallecimiento: {d['fallecimiento']}." if d.get("fallecimiento") else ""))
    if d.get("expediente"):
        lines.append(f"Expediente: {d['expediente']}.")
    lines.append(
        "El anuncio publica la referencia catastral de este inmueble." if published
        else "Inmueble localizado a partir de la dirección publicada: hay que verificar que es el mismo (nota simple)."
    )
    db.add(Note(case_id=c.id, author_id=user.id, kind="enlace", body=" ".join(lines), link_url=n.url_html))
    db.add(Evidence(
        case_id=c.id, parcel_id=p.id, kind="anuncio_oficial", source_key="boe", url=n.url_html,
        observed_at=datetime(n.pub_date.year, n.pub_date.month, n.pub_date.day, tzinfo=timezone.utc),
        summary=lines[0] + (" Referencia publicada en el anuncio." if published else " Dirección del anuncio geocodificada (por verificar)."),
        data={"external_id": n.external_id, "kind": n.kind, "match": m},
        evidence_level="hecho_acreditado" if published else "indicio",
    ))
    n.case_id, n.status = c.id, "expediente"
    n.reviewed_by, n.reviewed_at = user.email, datetime.now(timezone.utc)
    recompute_case_scores(db, c)
    audit.record(db, action="crear" if created else "enlazar", entity_type="case", entity_id=c.id, case_id=c.id, actor=user, summary=f"Expediente desde el anuncio {n.external_id}")
    db.commit()
    return {"case_id": str(c.id), "case_code": c.code, "created": created}
