"""Lógica de expedientes (CRM): índices, serialización e investigación de contactos."""
from __future__ import annotations

import uuid

from geoalchemy2.shape import to_shape
from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext
from app.models import Attachment, Case, CaseParty, ContactLead, LegalTask, Municipality, Ownership, Parcel, Person, PipelineStage, Succession
from app.services import audit, scoring


def contact_known_clause():
    """Expediente con vía de contacto conocida: persona o canal anotados en la ficha, o una vía de
    contacto con la identidad confirmada por una persona (las coincidencias probables no cuentan)."""
    return or_(
        func.nullif(func.trim(Case.contact_person), "").is_not(None),
        func.nullif(func.trim(Case.contact_channel), "").is_not(None),
        exists().where(ContactLead.case_id == Case.id, ContactLead.validation_status == "identidad_confirmada"),
    )


def recompute_case_scores(db: Session, c: Case) -> None:
    p = db.get(Parcel, c.parcel_id) if c.parcel_id else None
    if p:
        c.abandonment_score, c.abandonment_level, c.abandonment_confidence = p.abandonment_score, p.abandonment_level, p.abandonment_confidence
    n_owners = db.scalar(select(func.count()).select_from(CaseParty).where(CaseParty.case_id == c.id, CaseParty.role.in_(("titular", "cotitular")))) or 0
    c.legal_complexity_score, _ = scoring.legal_complexity_index(c.owner_status, c.succession_status, n_owners, bool(c.registry_status and "discrep" in c.registry_status.lower()))
    has_contact = bool(db.scalar(select(func.count()).select_from(ContactLead).where(ContactLead.case_id == c.id, ContactLead.validation_status == "identidad_confirmada")))
    stage = db.get(PipelineStage, c.stage_id)
    c.commercial_score, _ = scoring.commercial_index(
        built_area_m2=p.built_area_m2 if p else None,
        plot_area_m2=p.area_m2 if p else None,
        abandonment_score=c.abandonment_score,
        estimated_price=c.asking_price or c.estimated_price,
        potential_value=c.potential_value,
        rehab_cost=c.rehab_cost,
        acquisition_costs=c.acquisition_costs,
        has_contact=has_contact,
        owner_interested=bool(stage and stage.key in ("interesado_vender", "visita_pendiente", "oferta_realizada", "negociacion")),
        priority=c.priority,
    )
    open_tasks = db.scalar(select(func.count()).select_from(LegalTask).where(LegalTask.case_id == c.id, LegalTask.status.in_(("pendiente", "en_curso", "esperando_respuesta")))) or 0
    has_cat = bool(p and (p.n_buildings or p.built_area_m2 or p.geom is not None))
    c.research_score = scoring.research_progress(stage.key if stage else None, has_cat, n_owners, has_contact, open_tasks)


def case_summary(db: Session, c: Case) -> dict:
    p = db.get(Parcel, c.parcel_id) if c.parcel_id else None
    stage = db.get(PipelineStage, c.stage_id)
    m = db.get(Municipality, c.municipality_id) if c.municipality_id else None
    cover = db.get(Attachment, c.cover_attachment_id) if c.cover_attachment_id else None
    if cover is None:
        cover = db.scalar(select(Attachment).where(Attachment.case_id == c.id, Attachment.kind == "photo", Attachment.deleted_at.is_(None)).order_by(Attachment.created_at).limit(1))
    contacts = db.scalar(select(func.count()).select_from(ContactLead).where(ContactLead.case_id == c.id, ContactLead.validation_status.in_(("identidad_confirmada", "coincidencia_probable")))) or 0
    cen = to_shape(p.centroid) if p is not None and p.centroid is not None else None
    return {
        "id": str(c.id),
        "code": c.code,
        "title": c.title,
        "origin": c.origin,
        "stage": {"id": str(stage.id), "key": stage.key, "label": stage.label, "color": stage.color} if stage else None,
        "cadastral_ref": p.cadastral_ref if p else None,
        "parcel_id": str(p.id) if p else None,
        "address": (p.address if p else None) or c.title,
        "municipality": m.name if m else (p.municipality_name if p else None),
        "province": m.province_name if m else (p.province_name if p else None),
        "area_m2": p.area_m2 if p else None,
        "built_area_m2": p.built_area_m2 if p else None,
        "year_built": p.year_built if p else None,
        "owner_status": c.owner_status,
        "succession_status": c.succession_status,
        "conservation_state": c.conservation_state,
        "scores": {
            "abandonment": c.abandonment_score,
            "abandonment_level": c.abandonment_level,
            "abandonment_confidence": c.abandonment_confidence,
            "legal_complexity": c.legal_complexity_score,
            "commercial": c.commercial_score,
            "research": c.research_score,
        },
        "prices": {k: (float(getattr(c, k)) if getattr(c, k) is not None else None) for k in ("estimated_price", "asking_price", "offer_price", "negotiated_price", "rehab_cost", "potential_value", "acquisition_costs")},
        "contact": {
            "person": c.contact_person,
            "channel": c.contact_channel,
            "status": c.contact_status,
            "last_contact_at": c.last_contact_at.isoformat() if c.last_contact_at else None,
            "next_followup_at": c.next_followup_at.isoformat() if c.next_followup_at else None,
            "result": c.contact_result,
            "validated_leads": contacts,
            "known": bool((c.contact_person or "").strip() or (c.contact_channel or "").strip())
            or bool(db.scalar(select(func.count()).select_from(ContactLead).where(ContactLead.case_id == c.id, ContactLead.validation_status == "identidad_confirmada"))),
        },
        "next_action": c.next_action,
        "priority": c.priority,
        "registry_status": c.registry_status,
        "cover_attachment_id": str(cover.id) if cover else None,
        "lon": cen.x if cen else None,
        "lat": cen.y if cen else None,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


def run_contact_research(db: Session, case_id: uuid.UUID, person_id: uuid.UUID, legal_basis: str, ctx: QueryContext, actor_label: str | None = None) -> dict:
    from app.services.web_research import run_search

    case = db.get(Case, case_id)
    person = db.get(Person, person_id)
    if not case or not person or person.deleted_at:
        raise ValueError("Expediente o persona no encontrados")
    linked = db.scalar(select(CaseParty).where(CaseParty.case_id == case_id, CaseParty.person_id == person_id))
    owns = db.scalar(select(Ownership).where(Ownership.person_id == person_id, Ownership.parcel_id == case.parcel_id))
    if not linked and not owns:
        raise PermissionError("La persona no está vinculada documentalmente a este expediente")
    m = db.get(Municipality, case.municipality_id) if case.municipality_id else None
    results = run_search(person.full_name, m.name if m else None, person.kind == "legal", ctx)
    for r in results:
        db.add(
            ContactLead(
                case_id=case_id,
                person_id=person_id,
                related_name=person.full_name,
                source_key="brave_search",
                url=r["url"],
                match_reason=f"{r['match_reason']} Consulta: {r['query']}. Título: {r.get('title') or ''}",
                confidence=r["confidence"],
                channel=None,
                value=None,
                validation_status="no_confirmada",
                legal_basis=legal_basis,
            )
        )
    audit.record(db, action="busqueda_web", entity_type="person", entity_id=person_id, case_id=case_id, actor_label=actor_label or "usuario", summary=f"Búsqueda web contextual: {len(results)} resultados pendientes de validación", data={"legal_basis": legal_basis})
    db.commit()
    return {"results": len(results)}


def succession_overview(db: Session, case_id: uuid.UUID) -> list[dict]:
    out = []
    for s in db.scalars(select(Succession).where(Succession.case_id == case_id)).all():
        out.append({"id": str(s.id), "status": s.status, "evidence_level": s.evidence_level, "deceased_person_id": str(s.deceased_person_id) if s.deceased_person_id else None, "death_certificate_obtained": s.death_certificate_obtained, "last_will_certificate_obtained": s.last_will_certificate_obtained, "heirs_declaration": s.heirs_declaration, "notary": s.notary, "notes": s.notes})
    return out
