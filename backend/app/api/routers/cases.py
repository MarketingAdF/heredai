"""CRM inmobiliario."""
import uuid
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import ROLE_RANK, current_user, require
from app.connectors.base import QueryContext
from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import encrypt_field
from app.models import (
    Activity, Attachment, Case, CaseParty, ContactLead, Deal, Evidence, LegalTask, Note, Ownership, Parcel, Person, PipelineStage, Succession, User,
)
from app.models.people import EVIDENCE_LEVELS, OWNER_STATUSES
from app.services import audit, cadastre_service, costs, crawler
from app.services.case_service import case_summary, contact_known_clause, recompute_case_scores, succession_overview
from app.services.legal import LEGAL_TASK_TEMPLATES
from app.services.storage import get_storage

router = APIRouter(prefix="/api", tags=["crm"])

EvidenceLevel = Literal["hecho_acreditado", "indicio", "hipotesis", "pendiente"]


def _case(db: Session, case_id: uuid.UUID) -> Case:
    c = db.get(Case, case_id)
    if not c or c.deleted_at:
        raise HTTPException(404, "Expediente no encontrado")
    return c


def _user_label(db: Session, uid) -> str | None:
    if not uid:
        return None
    u = db.get(User, uid)
    return u.full_name if u else None


# ---------------- Estados ----------------


@router.get("/pipeline-stages")
def stages(db: Session = Depends(get_db), _: User = Depends(current_user)):
    return [{"id": str(s.id), "key": s.key, "label": s.label, "color": s.color, "position": s.position, "is_terminal": s.is_terminal, "active": s.active} for s in db.scalars(select(PipelineStage).order_by(PipelineStage.position)).all()]


class StageBody(BaseModel):
    key: str | None = None
    label: str
    color: str = "#94a3b8"
    position: int | None = None
    is_terminal: bool = False
    active: bool = True


@router.post("/pipeline-stages")
def create_stage(body: StageBody, db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    key = body.key or body.label.lower().replace(" ", "_")[:50]
    pos = body.position if body.position is not None else (db.scalar(select(func.max(PipelineStage.position))) or 0) + 1
    s = PipelineStage(key=key, label=body.label, color=body.color, position=pos, is_terminal=body.is_terminal, active=body.active)
    db.add(s)
    db.commit()
    return {"id": str(s.id)}


@router.patch("/pipeline-stages/{stage_id}")
def update_stage(stage_id: uuid.UUID, body: StageBody, db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    s = db.get(PipelineStage, stage_id)
    if not s:
        raise HTTPException(404)
    s.label, s.color, s.is_terminal, s.active = body.label, body.color, body.is_terminal, body.active
    if body.position is not None:
        s.position = body.position
    db.commit()
    return {"ok": True}


# ---------------- Expedientes ----------------

SORTS = {
    "abandono": Case.abandonment_score.desc().nulls_last(),
    "complejidad": Case.legal_complexity_score.desc().nulls_last(),
    "interes": Case.commercial_score.desc().nulls_last(),
    "investigacion": Case.research_score.desc().nulls_last(),
    "prioridad": Case.priority.desc(),
    "precio": Case.asking_price.asc().nulls_last(),
    "recientes": Case.created_at.desc(),
    "actualizados": Case.updated_at.desc(),
    "seguimiento": Case.next_followup_at.asc().nulls_last(),
}


@router.get("/cases")
def list_cases(
    q: str | None = None,
    stage: str | None = None,
    municipality: str | None = None,
    sort: str = "actualizados",
    min_abandonment: float | None = None,
    owner_status: str | None = None,
    succession_pending: bool | None = None,
    has_contact: bool | None = None,
    contact_known: bool | None = None,
    top: bool | None = None,
    include_terminal: bool = True,
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db),
    _: User = Depends(current_user),
):
    from app.models import Municipality

    stmt = select(Case).join(PipelineStage, PipelineStage.id == Case.stage_id).outerjoin(Parcel, Parcel.id == Case.parcel_id).where(Case.deleted_at.is_(None))
    if q:
        stmt = stmt.where(or_(Case.code.ilike(f"%{q}%"), Case.title.ilike(f"%{q}%"), Parcel.cadastral_ref.ilike(f"%{q}%"), Parcel.address.ilike(f"%{q}%")))
    if stage:
        stmt = stmt.where(PipelineStage.key == stage)
    if not include_terminal:
        stmt = stmt.where(PipelineStage.is_terminal.is_(False))
    if municipality:
        stmt = stmt.join(Municipality, Municipality.id == Case.municipality_id).where(Municipality.ine_code == municipality)
    if min_abandonment is not None:
        stmt = stmt.where(Case.abandonment_score >= min_abandonment)
    if owner_status:
        stmt = stmt.where(Case.owner_status == owner_status)
    if succession_pending:
        stmt = stmt.where(or_(Case.owner_status.in_(("titular_fallecido_acreditado", "posible_sucesion", "indicios_fallecimiento_pendientes", "herencia_en_tramitacion")), Case.succession_status.in_(("sin_verificar", "comunidad_hereditaria", "en_tramitacion", "yacente"))))
    if has_contact:
        stmt = stmt.where(Case.id.in_(select(ContactLead.case_id).where(ContactLead.validation_status.in_(("identidad_confirmada", "coincidencia_probable")))))
    if contact_known is not None:
        stmt = stmt.where(contact_known_clause() if contact_known else ~contact_known_clause())
    if top:
        from app.services.scoring import TOP_THRESHOLD

        stmt = stmt.where(Case.commercial_score >= TOP_THRESHOLD)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    if sort == "superficie":
        order = Parcel.built_area_m2.desc().nulls_last()
    elif sort == "antiguedad":
        order = Parcel.year_built.asc().nulls_last()
    else:
        order = SORTS.get(sort, SORTS["actualizados"])
    rows = db.scalars(stmt.order_by(order, Case.created_at.desc()).offset(offset).limit(min(limit, 500))).all()
    return {"total": total, "items": [case_summary(db, c) for c in rows]}


class CaseCreate(BaseModel):
    cadastral_ref: str | None = None
    parcel_id: uuid.UUID | None = None
    title: str | None = None
    lon: float | None = None
    lat: float | None = None


@router.post("/cases", status_code=201)
def create_case(body: CaseCreate, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    p = None
    if body.parcel_id:
        p = db.get(Parcel, body.parcel_id)
    elif body.cadastral_ref:
        rc = body.cadastral_ref.strip().upper()[:14]
        p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc)) or cadastre_service.ensure_parcel_stub(db, rc, body.lon, body.lat, "manual")
    if p is None:
        raise HTTPException(422, "Indica una parcela o referencia catastral")
    if p.is_residential is False:
        # Heredai se centra exclusivamente en viviendas en desuso.
        raise HTTPException(422, "Heredai solo gestiona viviendas: el Catastro registra esta parcela con uso no residencial")
    existing = db.scalar(select(Case).where(Case.parcel_id == p.id, Case.deleted_at.is_(None)))
    if existing:
        raise HTTPException(409, {"message": "Ya existe un expediente para esta parcela", "case_id": str(existing.id)})
    stage = db.scalar(select(PipelineStage).where(PipelineStage.key == "detectado"))
    c = crawler.create_case_for_parcel(db, p, stage, origin="manual", created_by=user, title=body.title)
    if p.n_buildings or p.built_area_m2:
        c.stage_id = db.scalar(select(PipelineStage.id).where(PipelineStage.key == "catastro_comprobado")) or c.stage_id
    recompute_case_scores(db, c)
    audit.record(db, action="crear", entity_type="case", entity_id=c.id, case_id=c.id, actor=user, summary=f"Ficha creada para la parcela {p.cadastral_ref}")
    db.commit()
    return case_summary(db, c)


@router.get("/cases/{case_id}")
def get_case(case_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(current_user)):
    c = _case(db, case_id)
    d = case_summary(db, c)
    p = db.get(Parcel, c.parcel_id) if c.parcel_id else None
    d["parcel"] = cadastre_service.parcel_to_dict(db, p) if p else None
    from app.services.case_service import commercial_breakdown

    d["commercial_factors"] = commercial_breakdown(db, c)[1]
    d["street"] = ((p.raw or {}).get("entorno") if p else None)
    d["parties"] = [
        {
            "id": str(cp.id), "role": cp.role, "evidence_level": cp.evidence_level, "source_note": cp.source_note,
            "person": {"id": str(per.id), "full_name": per.full_name, "kind": per.kind, "life_status": per.life_status, "life_status_evidence": per.life_status_evidence, "has_tax_id": bool(per.tax_id_enc)},
            "attachment_id": str(cp.attachment_id) if cp.attachment_id else None,
        }
        for cp, per in db.execute(select(CaseParty, Person).join(Person, Person.id == CaseParty.person_id).where(CaseParty.case_id == c.id, Person.deleted_at.is_(None))).all()
    ]
    d["ownerships"] = [
        {"id": str(o.id), "person": per.full_name, "person_id": str(per.id), "role": o.role, "share_pct": o.share_pct, "source_key": o.source_key, "source_detail": o.source_detail, "consulted_at": o.consulted_at.isoformat() if o.consulted_at else None, "result": o.result, "verification_status": o.verification_status, "attachment_id": str(o.attachment_id) if o.attachment_id else None}
        for o, per in db.execute(select(Ownership, Person).join(Person, Person.id == Ownership.person_id).where(Ownership.parcel_id == c.parcel_id, Person.deleted_at.is_(None))).all()
    ] if c.parcel_id else []
    d["successions"] = succession_overview(db, c.id)
    d["notes"] = [
        {"id": str(n.id), "kind": n.kind, "body": n.body, "link_url": n.link_url, "pinned": n.pinned, "author": _user_label(db, n.author_id), "author_id": str(n.author_id) if n.author_id else None, "created_at": n.created_at.isoformat(), "updated_at": n.updated_at.isoformat()}
        for n in db.scalars(select(Note).where(Note.case_id == c.id, Note.deleted_at.is_(None)).order_by(Note.pinned.desc(), Note.created_at.desc())).all()
    ]
    d["attachments"] = [
        {"id": str(a.id), "kind": a.kind, "filename": a.filename, "content_type": a.content_type, "size_bytes": a.size_bytes, "caption": a.caption, "uploaded_by": _user_label(db, a.uploaded_by), "created_at": a.created_at.isoformat(), "is_sensitive": a.is_sensitive}
        for a in db.scalars(select(Attachment).where(or_(Attachment.case_id == c.id, Attachment.parcel_id == c.parcel_id) if c.parcel_id else Attachment.case_id == c.id, Attachment.deleted_at.is_(None)).order_by(Attachment.created_at.desc())).all()
        if not a.is_sensitive or ROLE_RANK.get(user.role, 0) >= ROLE_RANK["analyst"]
    ]
    d["evidences"] = [
        {"id": str(e.id), "kind": e.kind, "source_key": e.source_key, "url": e.url, "summary": e.summary, "data": e.data, "evidence_level": e.evidence_level, "confidence": e.confidence, "observed_at": e.observed_at.isoformat() if e.observed_at else None, "created_at": e.created_at.isoformat(), "attachment_id": str(e.attachment_id) if e.attachment_id else None, "reviewed": e.reviewed}
        for e in db.scalars(select(Evidence).where(or_(Evidence.case_id == c.id, Evidence.parcel_id == c.parcel_id) if c.parcel_id else Evidence.case_id == c.id).order_by(Evidence.created_at.desc())).all()
    ]
    d["contact_leads"] = [
        {"id": str(l.id), "related_name": l.related_name, "source_key": l.source_key, "url": l.url, "consulted_at": l.consulted_at.isoformat(), "match_reason": l.match_reason, "confidence": l.confidence, "channel": l.channel, "value": l.value, "validation_status": l.validation_status, "legal_basis": l.legal_basis}
        for l in db.scalars(select(ContactLead).where(ContactLead.case_id == c.id).order_by(ContactLead.created_at.desc())).all()
    ]
    d["deals"] = [
        {"id": str(x.id), "kind": x.kind, "amount": float(x.amount) if x.amount is not None else None, "date": x.deal_date.isoformat() if x.deal_date else None, "status": x.status, "notes": x.notes}
        for x in db.scalars(select(Deal).where(Deal.case_id == c.id).order_by(Deal.created_at.desc())).all()
    ]
    d["legal_tasks"] = [task_dict(t) for t in db.scalars(select(LegalTask).where(LegalTask.case_id == c.id).order_by(LegalTask.created_at.desc())).all()]
    return d


class CasePatch(BaseModel):
    title: str | None = None
    stage_id: uuid.UUID | None = None
    owner_status: str | None = None
    succession_status: str | None = None
    registry_status: str | None = None
    conservation_state: str | None = None
    priority: int | None = None
    estimated_price: float | None = None
    asking_price: float | None = None
    offer_price: float | None = None
    negotiated_price: float | None = None
    rehab_cost: float | None = None
    potential_value: float | None = None
    acquisition_costs: float | None = None
    contact_person: str | None = None
    contact_channel: str | None = None
    contact_status: str | None = None
    last_contact_at: date | None = None
    next_followup_at: date | None = None
    contact_result: str | None = None
    next_action: str | None = None
    cover_attachment_id: uuid.UUID | None = None


@router.patch("/cases/{case_id}")
def patch_case(case_id: uuid.UUID, body: CasePatch, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    c = _case(db, case_id)
    changes = body.model_dump(exclude_unset=True)
    if "owner_status" in changes and changes["owner_status"] not in OWNER_STATUSES:
        raise HTTPException(422, f"owner_status debe ser uno de {OWNER_STATUSES}")
    if changes.get("owner_status") == "titular_fallecido_acreditado":
        # Solo con documento: certificado de defunción adjunto como evidencia de nivel hecho_acreditado
        has_doc = db.scalar(select(func.count()).select_from(Evidence).where(Evidence.case_id == c.id, Evidence.kind == "documento", Evidence.evidence_level == "hecho_acreditado", Evidence.attachment_id.is_not(None)))
        if not has_doc:
            raise HTTPException(422, "Para marcar 'fallecido acreditado' adjunta antes el documento justificativo como evidencia de nivel 'hecho acreditado'.")
    old_stage = c.stage_id
    for k, v in changes.items():
        setattr(c, k, v)
    recompute_case_scores(db, c)
    summary = ", ".join(f"{k}" for k in changes)
    if "stage_id" in changes and old_stage != c.stage_id:
        st = db.get(PipelineStage, c.stage_id)
        audit.record(db, action="cambio_estado", entity_type="case", entity_id=c.id, case_id=c.id, actor=user, summary=f"Estado → {st.label if st else c.stage_id}")
    else:
        audit.record(db, action="actualizar", entity_type="case", entity_id=c.id, case_id=c.id, actor=user, summary=f"Campos actualizados: {summary}", data={k: str(v) for k, v in changes.items()})
    db.commit()
    return case_summary(db, c)


@router.delete("/cases/{case_id}")
def delete_case(case_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    c = _case(db, case_id)
    c.deleted_at = datetime.now(timezone.utc)
    audit.record(db, action="eliminar", entity_type="case", entity_id=c.id, case_id=c.id, actor=user, summary="Expediente eliminado")
    db.commit()
    return {"ok": True}


@router.get("/cases/{case_id}/activity")
def activity(case_id: uuid.UUID, db: Session = Depends(get_db), _: User = Depends(current_user)):
    return [
        {"id": str(a.id), "created_at": a.created_at.isoformat(), "actor": a.actor_label, "action": a.action, "entity_type": a.entity_type, "summary": a.summary}
        for a in db.scalars(select(Activity).where(Activity.case_id == case_id).order_by(Activity.created_at.desc()).limit(500)).all()
    ]


# ---------------- Notas ----------------


class NoteBody(BaseModel):
    body: str = Field(min_length=1, max_length=20000)
    kind: Literal["nota", "visita", "llamada", "observacion", "enlace", "transcripcion"] = "nota"
    link_url: str | None = None
    pinned: bool = False


@router.post("/cases/{case_id}/notes", status_code=201)
def add_note(case_id: uuid.UUID, body: NoteBody, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    c = _case(db, case_id)
    n = Note(case_id=c.id, author_id=user.id, kind=body.kind, body=body.body, link_url=body.link_url, pinned=body.pinned)
    db.add(n)
    db.flush()
    audit.record(db, action="nota", entity_type="note", entity_id=n.id, case_id=c.id, actor=user, summary=f"{body.kind.capitalize()}: {body.body[:140]}")
    c.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": str(n.id)}


@router.patch("/notes/{note_id}")
def edit_note(note_id: uuid.UUID, body: NoteBody, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    n = db.get(Note, note_id)
    if not n or n.deleted_at:
        raise HTTPException(404)
    if n.author_id != user.id and ROLE_RANK[user.role] < ROLE_RANK["analyst"]:
        raise HTTPException(403, "Solo el autor o un analista pueden editar la nota")
    n.body, n.kind, n.link_url, n.pinned = body.body, body.kind, body.link_url, body.pinned
    audit.record(db, action="editar_nota", entity_type="note", entity_id=n.id, case_id=n.case_id, actor=user, summary=f"Nota editada: {body.body[:140]}")
    db.commit()
    return {"ok": True}


@router.delete("/notes/{note_id}")
def delete_note(note_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    n = db.get(Note, note_id)
    if not n or n.deleted_at:
        raise HTTPException(404)
    if n.author_id != user.id and ROLE_RANK[user.role] < ROLE_RANK["analyst"]:
        raise HTTPException(403, "Solo el autor o un analista pueden eliminar la nota")
    n.deleted_at = datetime.now(timezone.utc)
    audit.record(db, action="eliminar_nota", entity_type="note", entity_id=n.id, case_id=n.case_id, actor=user, summary="Nota eliminada")
    db.commit()
    return {"ok": True}


# ---------------- Adjuntos (fotos, documentos, audios) ----------------

ALLOWED = {
    "photo": ("image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"),
    "document": ("application/pdf", "image/jpeg", "image/png", "text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword"),
    "audio": ("audio/mpeg", "audio/mp4", "audio/webm", "audio/ogg", "audio/wav", "audio/x-m4a"),
}


@router.post("/cases/{case_id}/attachments", status_code=201)
async def upload(case_id: uuid.UUID, file: UploadFile = File(...), kind: Literal["photo", "document", "audio"] = Form("photo"), caption: str | None = Form(None), is_sensitive: bool = Form(False), db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    c = _case(db, case_id)
    ct = (file.content_type or "").lower()
    if ct not in ALLOWED[kind]:
        raise HTTPException(415, f"Tipo {ct} no admitido para {kind}")
    data = await file.read()
    if len(data) > get_settings().max_upload_mb * 1024 * 1024:
        raise HTTPException(413, "Fichero demasiado grande")
    key, sha = get_storage().put(data, file.filename or "fichero", ct, prefix=f"cases/{c.id}")
    a = Attachment(case_id=c.id, parcel_id=c.parcel_id, kind=kind, filename=(file.filename or "fichero")[:300], content_type=ct, size_bytes=len(data), sha256=sha, storage_key=key, caption=caption, uploaded_by=user.id, is_sensitive=is_sensitive)
    db.add(a)
    db.flush()
    if kind == "photo" and not c.cover_attachment_id:
        c.cover_attachment_id = a.id
    audit.record(db, action="adjuntar", entity_type="attachment", entity_id=a.id, case_id=c.id, actor=user, summary=f"{kind}: {a.filename}" + (f" – {caption}" if caption else ""))
    db.commit()
    return {"id": str(a.id)}


@router.get("/attachments/{att_id}/content")
def download(att_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(current_user)):
    a = db.get(Attachment, att_id)
    if not a or a.deleted_at:
        raise HTTPException(404)
    if a.is_sensitive and ROLE_RANK[user.role] < ROLE_RANK["analyst"]:
        raise HTTPException(403)
    return Response(get_storage().get(a.storage_key), media_type=a.content_type, headers={"Content-Disposition": f'inline; filename="{a.filename}"', "Cache-Control": "private, max-age=3600"})


@router.delete("/attachments/{att_id}")
def delete_attachment(att_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    a = db.get(Attachment, att_id)
    if not a or a.deleted_at:
        raise HTTPException(404)
    if a.uploaded_by != user.id and ROLE_RANK[user.role] < ROLE_RANK["analyst"]:
        raise HTTPException(403)
    a.deleted_at = datetime.now(timezone.utc)
    get_storage().delete(a.storage_key)
    if a.case_id:
        c = db.get(Case, a.case_id)
        if c and c.cover_attachment_id == a.id:
            c.cover_attachment_id = None
    audit.record(db, action="eliminar_adjunto", entity_type="attachment", entity_id=a.id, case_id=a.case_id, actor=user, summary=f"Adjunto eliminado: {a.filename}")
    db.commit()
    return {"ok": True}


# ---------------- Personas y titularidad ----------------


class PersonBody(BaseModel):
    full_name: str = Field(min_length=2)
    kind: Literal["natural", "legal"] = "natural"
    tax_id: str | None = None
    legal_basis: str = Field(min_length=10, description="Base de legitimación del tratamiento")
    source_description: str = Field(min_length=5, description="Origen documental del dato")
    notes: str | None = None


class PartyBody(BaseModel):
    person: PersonBody | None = None
    person_id: uuid.UUID | None = None
    role: Literal["titular", "cotitular", "posible_heredero", "heredero_acreditado", "representante", "abogado", "notario", "administrador", "otro"]
    evidence_level: EvidenceLevel = "pendiente"
    source_note: str = Field(min_length=5)
    attachment_id: uuid.UUID | None = None


def _make_person(db: Session, body: PersonBody, user: User) -> Person:
    p = Person(full_name=body.full_name.strip(), kind=body.kind, legal_basis=body.legal_basis, source_description=body.source_description, notes=body.notes, created_by=user.id)
    if body.tax_id:
        try:
            p.tax_id_enc = encrypt_field(body.tax_id.strip().upper())
        except RuntimeError as e:
            raise HTTPException(422, str(e))
    db.add(p)
    db.flush()
    return p


@router.post("/cases/{case_id}/parties", status_code=201)
def add_party(case_id: uuid.UUID, body: PartyBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    c = _case(db, case_id)
    if body.role in ("heredero_acreditado",) and body.evidence_level != "hecho_acreditado":
        raise HTTPException(422, "Un heredero 'acreditado' exige nivel de evidencia 'hecho_acreditado' y documento")
    if body.evidence_level == "hecho_acreditado" and not body.attachment_id:
        raise HTTPException(422, "Un hecho acreditado requiere adjuntar el documento justificativo")
    person = db.get(Person, body.person_id) if body.person_id else (_make_person(db, body.person, user) if body.person else None)
    if person is None:
        raise HTTPException(422, "Indica la persona")
    cp = CaseParty(case_id=c.id, person_id=person.id, role=body.role, evidence_level=body.evidence_level, source_note=body.source_note, attachment_id=body.attachment_id)
    db.add(cp)
    audit.record(db, action="vincular_persona", entity_type="case_party", entity_id=person.id, case_id=c.id, actor=user, summary=f"{body.role}: {person.full_name} ({body.evidence_level}) – fuente: {body.source_note[:120]}")
    recompute_case_scores(db, c)
    db.commit()
    return {"id": str(cp.id), "person_id": str(person.id)}


@router.delete("/parties/{party_id}")
def remove_party(party_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    cp = db.get(CaseParty, party_id)
    if not cp:
        raise HTTPException(404)
    audit.record(db, action="desvincular_persona", entity_type="case_party", entity_id=cp.person_id, case_id=cp.case_id, actor=user, summary="Persona desvinculada del expediente")
    db.delete(cp)
    db.commit()
    return {"ok": True}


class OwnershipBody(BaseModel):
    person: PersonBody | None = None
    person_id: uuid.UUID | None = None
    role: Literal["titular", "cotitular", "usufructuario", "nudo_propietario"] = "titular"
    share_pct: float | None = Field(default=None, ge=0, le=100)
    source_key: Literal["nota_simple", "documentacion_aportada", "certificacion_registral", "catastro_datos_protegidos_autorizado"]
    source_detail: str | None = None
    consulted_at: date
    result: str | None = None
    verification_status: Literal["sin_verificar", "verificado_documental", "descartado"] = "sin_verificar"
    attachment_id: uuid.UUID | None = None
    registry_office: str | None = None
    finca_number: str | None = None
    idufir_cru: str | None = None


@router.post("/cases/{case_id}/ownerships", status_code=201)
def add_ownership(case_id: uuid.UUID, body: OwnershipBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    """Registra un titular SOLO a partir de una fuente legítima con fecha y documento."""
    from app.models import RegistryEstate

    c = _case(db, case_id)
    if not c.parcel_id:
        raise HTTPException(422, "El expediente no tiene parcela")
    if body.verification_status == "verificado_documental" and not body.attachment_id:
        raise HTTPException(422, "La verificación documental exige adjuntar el documento justificativo")
    person = db.get(Person, body.person_id) if body.person_id else (_make_person(db, body.person, user) if body.person else None)
    if person is None:
        raise HTTPException(422, "Indica la persona")
    re_id = None
    if body.finca_number or body.idufir_cru:
        re = RegistryEstate(parcel_id=c.parcel_id, property_id=c.property_id, registry_office=body.registry_office, finca_number=body.finca_number, idufir_cru=body.idufir_cru, last_registry_check=body.consulted_at, attachment_id=body.attachment_id)
        db.add(re)
        db.flush()
        re_id = re.id
    o = Ownership(person_id=person.id, parcel_id=c.parcel_id, property_id=c.property_id, registry_estate_id=re_id, role=body.role, share_pct=body.share_pct, source_key=body.source_key, source_detail=body.source_detail, consulted_at=body.consulted_at, result=body.result, verification_status=body.verification_status, attachment_id=body.attachment_id)
    db.add(o)
    if not db.scalar(select(CaseParty).where(CaseParty.case_id == c.id, CaseParty.person_id == person.id)):
        db.add(CaseParty(case_id=c.id, person_id=person.id, role="titular" if body.role == "titular" else "cotitular", evidence_level="hecho_acreditado" if body.verification_status == "verificado_documental" else "pendiente", source_note=f"{body.source_key} ({body.consulted_at.isoformat()})", attachment_id=body.attachment_id))
    db.flush()
    n_owners = db.scalar(select(func.count()).select_from(Ownership).where(Ownership.parcel_id == c.parcel_id, Ownership.verification_status != "descartado")) or 0
    if n_owners > 1 and c.owner_status in ("titularidad_desconocida", "informacion_insuficiente", "titularidad_aparentemente_vigente"):
        c.owner_status = "varios_titulares"
    elif c.owner_status in ("titularidad_desconocida", "informacion_insuficiente") and body.verification_status == "verificado_documental":
        c.owner_status = "titularidad_aparentemente_vigente"
    audit.record(db, action="titularidad", entity_type="ownership", entity_id=o.id, case_id=c.id, actor=user, summary=f"Titularidad registrada: {person.full_name} ({body.role}, {body.share_pct or '—'}%) – {body.source_key} {body.consulted_at.isoformat()} – {body.verification_status}")
    recompute_case_scores(db, c)
    db.commit()
    return {"id": str(o.id), "person_id": str(person.id)}


@router.get("/persons/{person_id}")
def get_person(person_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    from app.core.security import decrypt_field

    p = db.get(Person, person_id)
    if not p or p.deleted_at:
        raise HTTPException(404)
    audit.record(db, action="acceso_datos_personales", entity_type="person", entity_id=p.id, actor=user, summary=f"Consulta de ficha de persona {p.full_name}")
    db.commit()
    return {
        "id": str(p.id), "full_name": p.full_name, "kind": p.kind, "tax_id": decrypt_field(p.tax_id_enc) if user.role == "admin" else ("••••" if p.tax_id_enc else None),
        "life_status": p.life_status, "life_status_evidence": p.life_status_evidence, "death_date": p.death_date.isoformat() if p.death_date else None,
        "legal_basis": p.legal_basis, "source_description": p.source_description, "notes": p.notes,
        "properties": [{"parcel_id": str(o.parcel_id), "role": o.role, "share_pct": o.share_pct, "verification_status": o.verification_status} for o in db.scalars(select(Ownership).where(Ownership.person_id == p.id)).all()],
    }


class LifeStatusBody(BaseModel):
    life_status: Literal["vivo", "fallecido_acreditado", "indicios_fallecimiento", "desconocido"]
    evidence_level: EvidenceLevel
    death_date: date | None = None
    attachment_id: uuid.UUID | None = None
    note: str = Field(min_length=5)


@router.post("/persons/{person_id}/life-status")
def set_life_status(person_id: uuid.UUID, body: LifeStatusBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    p = db.get(Person, person_id)
    if not p or p.deleted_at:
        raise HTTPException(404)
    if body.life_status == "fallecido_acreditado" and (body.evidence_level != "hecho_acreditado" or not body.attachment_id):
        raise HTTPException(422, "El fallecimiento solo se marca como acreditado con documento (certificado de defunción) y nivel 'hecho_acreditado'. La falta de información NO es prueba de fallecimiento.")
    p.life_status, p.life_status_evidence, p.death_date = body.life_status, body.evidence_level, body.death_date
    for cp in db.scalars(select(CaseParty).where(CaseParty.person_id == p.id)).all():
        audit.record(db, action="estado_persona", entity_type="person", entity_id=p.id, case_id=cp.case_id, actor=user, summary=f"Estado de {p.full_name}: {body.life_status} ({body.evidence_level}) – {body.note[:150]}")
    db.commit()
    return {"ok": True}


@router.delete("/persons/{person_id}")
def erase_person(person_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    """Derecho de supresión (art. 17 RGPD): anonimiza y marca para purga definitiva."""
    p = db.get(Person, person_id)
    if not p:
        raise HTTPException(404)
    p.full_name, p.tax_id_enc, p.notes = "[suprimido]", None, None
    p.deleted_at = datetime.now(timezone.utc)
    for l in db.scalars(select(ContactLead).where(ContactLead.person_id == p.id)).all():
        l.related_name, l.value, l.url = "[suprimido]", None, None
    audit.record(db, action="supresion_rgpd", entity_type="person", entity_id=p.id, actor=user, summary="Datos personales suprimidos (derecho de supresión)")
    db.commit()
    return {"ok": True}


@router.get("/persons/{person_id}/export")
def export_person(person_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    """Derecho de acceso / portabilidad (arts. 15 y 20 RGPD)."""
    d = get_person(person_id, db, user)
    d["contact_leads"] = [{"url": l.url, "source": l.source_key, "consulted_at": l.consulted_at.isoformat(), "status": l.validation_status} for l in db.scalars(select(ContactLead).where(ContactLead.person_id == person_id)).all()]
    d["case_roles"] = [{"case_id": str(cp.case_id), "role": cp.role, "evidence_level": cp.evidence_level, "source_note": cp.source_note} for cp in db.scalars(select(CaseParty).where(CaseParty.person_id == person_id)).all()]
    return d


# ---------------- Sucesiones ----------------


class SuccessionBody(BaseModel):
    deceased_person_id: uuid.UUID | None = None
    status: Literal["sin_verificar", "comunidad_hereditaria", "en_tramitacion", "adjudicada", "yacente", "desconocida"] = "sin_verificar"
    evidence_level: EvidenceLevel = "pendiente"
    death_certificate_obtained: bool = False
    last_will_certificate_obtained: bool = False
    heirs_declaration: bool = False
    notary: str | None = None
    notes: str | None = None


@router.post("/cases/{case_id}/successions", status_code=201)
def add_succession(case_id: uuid.UUID, body: SuccessionBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    c = _case(db, case_id)
    s = Succession(case_id=c.id, **body.model_dump())
    db.add(s)
    c.succession_status = body.status
    audit.record(db, action="sucesion", entity_type="succession", case_id=c.id, actor=user, summary=f"Sucesión registrada: {body.status} ({body.evidence_level})")
    recompute_case_scores(db, c)
    db.commit()
    return {"id": str(s.id)}


@router.patch("/successions/{sid}")
def patch_succession(sid: uuid.UUID, body: SuccessionBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    s = db.get(Succession, sid)
    if not s:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    c = db.get(Case, s.case_id)
    c.succession_status = body.status
    audit.record(db, action="sucesion", entity_type="succession", entity_id=s.id, case_id=c.id, actor=user, summary=f"Sucesión actualizada: {body.status} ({body.evidence_level})")
    recompute_case_scores(db, c)
    db.commit()
    return {"ok": True}


# ---------------- Contactos ----------------


class LeadBody(BaseModel):
    person_id: uuid.UUID | None = None
    related_name: str
    source_key: str = "manual"
    url: str | None = None
    match_reason: str = Field(min_length=5)
    confidence: float | None = Field(default=None, ge=0, le=1)
    channel: Literal["profesional", "representante", "notificacion", "publicado", "otro"] | None = None
    value: str | None = None
    validation_status: Literal["identidad_confirmada", "coincidencia_probable", "no_confirmada", "descartado"] = "no_confirmada"
    legal_basis: str = Field(min_length=10)


@router.post("/cases/{case_id}/contact-leads", status_code=201)
def add_lead(case_id: uuid.UUID, body: LeadBody, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    c = _case(db, case_id)
    l = ContactLead(case_id=c.id, created_by=user.id, **body.model_dump())
    db.add(l)
    audit.record(db, action="contacto", entity_type="contact_lead", case_id=c.id, actor=user, summary=f"Vía de contacto: {body.related_name} · {body.channel or '—'} · {body.validation_status}")
    recompute_case_scores(db, c)
    db.commit()
    return {"id": str(l.id)}


class LeadPatch(BaseModel):
    validation_status: Literal["identidad_confirmada", "coincidencia_probable", "no_confirmada", "descartado"]
    channel: Literal["profesional", "representante", "notificacion", "publicado", "otro"] | None = None
    value: str | None = None
    note: str | None = None


@router.patch("/contact-leads/{lead_id}")
def validate_lead(lead_id: uuid.UUID, body: LeadPatch, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    l = db.get(ContactLead, lead_id)
    if not l:
        raise HTTPException(404)
    l.validation_status = body.validation_status
    if body.channel:
        l.channel = body.channel
    if body.value is not None:
        l.value = body.value
    audit.record(db, action="validar_contacto", entity_type="contact_lead", entity_id=l.id, case_id=l.case_id, actor=user, summary=f"Contacto {l.related_name} → {body.validation_status}" + (f": {body.note}" if body.note else ""))
    recompute_case_scores(db, db.get(Case, l.case_id))
    db.commit()
    return {"ok": True}


class ResearchBody(BaseModel):
    person_id: uuid.UUID
    legal_basis: str = Field(min_length=20)


@router.post("/cases/{case_id}/web-research")
def web_research(case_id: uuid.UUID, body: ResearchBody, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    from app.services.case_service import run_contact_research

    if not get_settings().brave_search_api_key:
        raise HTTPException(412, "Búsqueda web no configurada (BRAVE_SEARCH_API_KEY). Ver docs/CREDENCIALES.md")
    try:
        return run_contact_research(db, case_id, body.person_id, body.legal_basis, QueryContext(actor=user.email, purpose="localizacion de contacto"), user.full_name)
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/cases/{case_id}/full-search")
def full_search_endpoint(case_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    """Búsqueda completa de titular y contacto por vías legítimas (ver case_service.full_search)."""
    from app.services.case_service import full_search

    _case(db, case_id)
    return full_search(
        db, case_id, QueryContext(actor=user.email, purpose="busqueda_titular_contacto"), user.full_name,
        web_enabled=bool(get_settings().brave_search_api_key),
    )


@router.post("/cases/oportunidades/recalcular")
def recalc_opportunities(user: User = Depends(require("analyst"))):
    """Encola el cálculo de calle, comercio y valor de todos los expedientes (índice comercial y estrellas)."""
    from app.workers.celery_app import celery_app

    celery_app.send_task("app.workers.tasks.refresh_opportunities", kwargs={"only_missing": False})
    return {"encolado": True}


@router.get("/cases/{case_id}/valoracion")
def case_valuation(case_id: uuid.UUID, reforma_eur_m2: float | None = Query(None, ge=0, le=5000), db: Session = Depends(get_db), _: User = Depends(current_user)):
    """Metros cuadrados (Catastro) y estudio de precio de la zona (Ministerio de Vivienda). Orientativo."""
    from app.services.valuation import valuation

    c = _case(db, case_id)
    out = valuation(db, c, reforma_eur_m2)
    if db.dirty:  # la valoración se guarda en la parcela y mueve el índice comercial
        from app.services.case_service import recompute_case_scores

        recompute_case_scores(db, c)
        db.commit()
    return out


# ---------------- Operaciones ----------------


class DealBody(BaseModel):
    kind: Literal["oferta", "contraoferta", "senal", "compraventa"]
    amount: float | None = None
    deal_date: date | None = None
    status: Literal["abierta", "aceptada", "rechazada", "cerrada"] = "abierta"
    notes: str | None = None


@router.post("/cases/{case_id}/deals", status_code=201)
def add_deal(case_id: uuid.UUID, body: DealBody, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    c = _case(db, case_id)
    d = Deal(case_id=c.id, created_by=user.id, **body.model_dump())
    db.add(d)
    if body.kind == "oferta" and body.amount:
        c.offer_price = body.amount
    if body.status in ("aceptada", "cerrada") and body.amount:
        c.negotiated_price = body.amount
    audit.record(db, action="operacion", entity_type="deal", case_id=c.id, actor=user, summary=f"{body.kind.capitalize()} {body.amount or ''} € ({body.status})")
    db.commit()
    return {"id": str(d.id)}


# ---------------- Evidencias ----------------


class EvidenceBody(BaseModel):
    kind: Literal["visita", "documento", "foto_fachada", "ortofoto", "registro", "web", "catastro_dato", "observacion"]
    summary: str = Field(min_length=3)
    source_key: str = "manual"
    url: str | None = None
    attachment_id: uuid.UUID | None = None
    observed_at: datetime | None = None
    evidence_level: EvidenceLevel = "indicio"
    score: int | None = Field(default=None, ge=0, le=100, description="Solo visitas: intensidad de indicios físicos observados")


@router.post("/cases/{case_id}/evidences", status_code=201)
def add_evidence(case_id: uuid.UUID, body: EvidenceBody, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    c = _case(db, case_id)
    if body.evidence_level == "hecho_acreditado" and body.kind == "documento" and not body.attachment_id:
        raise HTTPException(422, "Un documento acreditativo requiere adjunto")
    data = {"score": body.score} if body.score is not None else {}
    e = Evidence(case_id=c.id, parcel_id=c.parcel_id, kind=body.kind, source_key=body.source_key, url=body.url, attachment_id=body.attachment_id, observed_at=body.observed_at, summary=body.summary, data=data, evidence_level=body.evidence_level, reviewed=True, reviewed_by=user.id)
    db.add(e)
    db.flush()
    if c.parcel_id and body.kind == "visita" and body.score is not None:
        cadastre_service.score_parcel(db, db.get(Parcel, c.parcel_id))
    recompute_case_scores(db, c)
    audit.record(db, action="evidencia", entity_type="evidence", entity_id=e.id, case_id=c.id, actor=user, summary=f"Evidencia {body.kind} ({body.evidence_level}): {body.summary[:140]}")
    db.commit()
    return {"id": str(e.id)}


@router.post("/cases/{case_id}/ai-analysis")
def ai_analysis(case_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(require("analyst"))):
    from app.services import ai, costs

    c = _case(db, case_id)
    if not ai.ai_enabled():
        raise HTTPException(412, "IA no configurada (ANTHROPIC_API_KEY). Ver docs/CREDENCIALES.md")
    p = db.get(Parcel, c.parcel_id)
    if p is None or (p.geom is None and p.centroid is None):
        raise HTTPException(422, "La parcela no tiene geometría")
    try:
        ev = ai.analyze_parcel_image(db, p, QueryContext(actor=user.email, purpose="analisis de imagen"), case_id=c.id)
    except costs.BudgetExceeded as e:
        raise HTTPException(402, str(e))
    cadastre_service.score_parcel(db, p)
    recompute_case_scores(db, c)
    audit.record(db, action="analisis_ia", entity_type="evidence", entity_id=ev.id, case_id=c.id, actor=user, summary=f"Análisis de ortofoto: {ev.summary[:160]}")
    db.commit()
    return {"evidence_id": str(ev.id), "summary": ev.summary, "data": ev.data}


# ---------------- Tareas legales ----------------


def task_dict(t: LegalTask) -> dict:
    return {
        "id": str(t.id), "case_id": str(t.case_id) if t.case_id else None, "kind": t.kind, "title": t.title, "status": t.status, "instructions": t.instructions,
        "legal_basis": t.legal_basis, "official_url": t.official_url, "cost_estimate_eur": float(t.cost_estimate_eur) if t.cost_estimate_eur is not None else None,
        "due_date": t.due_date.isoformat() if t.due_date else None, "result": t.result, "attachment_id": str(t.attachment_id) if t.attachment_id else None,
        "created_at": t.created_at.isoformat(), "completed_at": t.completed_at.isoformat() if t.completed_at else None,
    }


@router.get("/legal-task-templates")
def templates(_: User = Depends(current_user)):
    return LEGAL_TASK_TEMPLATES


class TaskBody(BaseModel):
    kind: str
    title: str | None = None
    due_date: date | None = None
    instructions: str | None = None


@router.post("/cases/{case_id}/legal-tasks", status_code=201)
def add_task(case_id: uuid.UUID, body: TaskBody, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    c = _case(db, case_id)
    t = LEGAL_TASK_TEMPLATES.get(body.kind, {})
    lt = LegalTask(case_id=c.id, kind=body.kind, title=body.title or t.get("title", body.kind), instructions=body.instructions or t.get("instructions", ""), legal_basis=t.get("legal_basis"), official_url=t.get("official_url"), cost_estimate_eur=t.get("cost_estimate_eur"), due_date=body.due_date, created_by=user.id)
    db.add(lt)
    db.flush()
    audit.record(db, action="tarea", entity_type="legal_task", entity_id=lt.id, case_id=c.id, actor=user, summary=f"Tarea creada: {lt.title}")
    recompute_case_scores(db, c)
    db.commit()
    return task_dict(lt)


@router.get("/legal-tasks")
def list_tasks(status: str | None = None, db: Session = Depends(get_db), _: User = Depends(current_user)):
    q = select(LegalTask, Case.code, Case.title).outerjoin(Case, Case.id == LegalTask.case_id)
    if status:
        q = q.where(LegalTask.status == status)
    rows = db.execute(q.order_by(LegalTask.status, LegalTask.due_date.asc().nulls_last(), LegalTask.created_at.desc()).limit(500)).all()
    return [task_dict(t) | {"case_code": code, "case_title": title} for t, code, title in rows]


class TaskPatch(BaseModel):
    status: Literal["pendiente", "en_curso", "esperando_respuesta", "completada", "cancelada"] | None = None
    result: str | None = None
    attachment_id: uuid.UUID | None = None
    due_date: date | None = None


@router.patch("/legal-tasks/{task_id}")
def patch_task(task_id: uuid.UUID, body: TaskPatch, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    t = db.get(LegalTask, task_id)
    if not t:
        raise HTTPException(404)
    was_done = t.status == "completada"
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(t, k, v)
    if body.status == "completada":
        t.completed_at = datetime.now(timezone.utc)
        if not was_done and t.kind == "nota_simple" and t.cost_estimate_eur:
            # La nota la paga una persona en la sede de los Registradores; se anota como gasto estimado.
            costs.add_cost(db, "consultas_registrales", "registradores.org", round(float(t.cost_estimate_eur) * 1.21, 2),
                           f"Nota simple: {t.title}", units=1, unit_label="finca", estimated=True, case_id=t.case_id)
    audit.record(db, action="tarea", entity_type="legal_task", entity_id=t.id, case_id=t.case_id, actor=user, summary=f"Tarea '{t.title}' → {t.status}" + (f": {body.result[:120]}" if body.result else ""))
    if t.case_id:
        recompute_case_scores(db, db.get(Case, t.case_id))
    db.commit()
    return task_dict(t)
