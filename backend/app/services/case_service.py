"""Lógica de expedientes (CRM): índices, serialización e investigación de contactos."""
from __future__ import annotations

import uuid

from geoalchemy2.shape import to_shape
from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext
from app.models import Attachment, Case, CaseParty, ContactLead, LegalTask, Municipality, Ownership, Parcel, Person, PipelineStage, Property, Succession
from app.services import audit, scoring


def contact_known_clause():
    """Expediente con vía de contacto conocida: persona o canal anotados en la ficha, o una vía de
    contacto con la identidad confirmada por una persona (las coincidencias probables no cuentan)."""
    return or_(
        func.nullif(func.trim(Case.contact_person), "").is_not(None),
        func.nullif(func.trim(Case.contact_channel), "").is_not(None),
        exists().where(ContactLead.case_id == Case.id, ContactLead.validation_status == "identidad_confirmada"),
    )


def commercial_inputs(db: Session, c: Case, p: Parcel | None, has_contact: bool, stage: PipelineStage | None) -> dict:
    """Datos para el índice comercial: Catastro, entorno de OSM y valoración guardados en la parcela, y CRM."""
    from app.services.valuation import surfaces

    raw = (p.raw or {}) if p else {}
    sup = surfaces(db, p) if p else {}
    val = raw.get("valoracion") or {}
    return dict(
        built_area_m2=sup.get("vivienda_m2") or (p.built_area_m2 if p else None),
        plot_area_m2=p.area_m2 if p else None,
        abandonment_score=c.abandonment_score,
        estimated_price=c.asking_price or c.estimated_price,
        potential_value=c.potential_value,
        rehab_cost=c.rehab_cost,
        acquisition_costs=c.acquisition_costs,
        has_contact=has_contact,
        owner_interested=bool(stage and stage.key in ("interesado_vender", "visita_pendiente", "oferta_realizada", "negociacion")),
        priority=c.priority,
        street=raw.get("entorno"),
        ground_floor_commerce=any(o["uso"].lower().startswith("comerc") for o in sup.get("otros_usos") or []),
        condition=p.worst_condition if p else None,
        market_value=val.get("valor_mercado"),
        market_trend_pct=val.get("variacion_anual_pct"),
    )


def commercial_breakdown(db: Session, c: Case) -> tuple[float, list[dict]]:
    """Índice comercial con sus factores explicados (para la ficha)."""
    p = db.get(Parcel, c.parcel_id) if c.parcel_id else None
    has_contact = bool(db.scalar(select(func.count()).select_from(ContactLead).where(ContactLead.case_id == c.id, ContactLead.validation_status == "identidad_confirmada")))
    return scoring.commercial_index(**commercial_inputs(db, c, p, has_contact, db.get(PipelineStage, c.stage_id)))


def recompute_case_scores(db: Session, c: Case) -> None:
    p = db.get(Parcel, c.parcel_id) if c.parcel_id else None
    if p:
        c.abandonment_score, c.abandonment_level, c.abandonment_confidence = p.abandonment_score, p.abandonment_level, p.abandonment_confidence
    n_owners = db.scalar(select(func.count()).select_from(CaseParty).where(CaseParty.case_id == c.id, CaseParty.role.in_(("titular", "cotitular")))) or 0
    c.legal_complexity_score, _ = scoring.legal_complexity_index(c.owner_status, c.succession_status, n_owners, bool(c.registry_status and "discrep" in c.registry_status.lower()))
    has_contact = bool(db.scalar(select(func.count()).select_from(ContactLead).where(ContactLead.case_id == c.id, ContactLead.validation_status == "identidad_confirmada")))
    stage = db.get(PipelineStage, c.stage_id)
    c.commercial_score, _ = scoring.commercial_index(**commercial_inputs(db, c, p, has_contact, stage))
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
            "top": scoring.is_top(c.commercial_score),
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


BASE_LEGAL_BUSQUEDA = (
    "Localización de una vía de contacto del titular acreditado documentalmente para proponerle la "
    "adquisición del inmueble (interés legítimo, art. 6.1.f RGPD, previa ponderación)."
)


def full_search(db: Session, case_id: uuid.UUID, ctx: QueryContext, actor_label: str | None = None, web_enabled: bool = False) -> dict:
    """Búsqueda completa de titular y contacto por vías legítimas, en un solo paso.

    1. Catastro (datos no protegidos): refresca dirección e inmuebles de la parcela.
    2. Boletines oficiales ya incorporados: anuncios que citan la referencia catastral o la parcela.
    3. Titularidad documentada: personas vinculadas al expediente por documento (nota simple, etc.).
    4. Búsqueda web contextual (si está configurada): solo sobre esas personas, nunca por apellidos.
    5. Tareas humanas que faltan (nota simple, revisión del Tablón Edictal): se preparan, no se ejecutan.
    Cada paso dice qué encontró o por qué no pudo hacerse; no se rellena nada por inferencia."""
    from sqlalchemy import cast, or_ as _or
    from sqlalchemy.dialects.postgresql import JSONB

    from app.connectors.base import SourceUnreachable
    from app.models import OfficialNotice
    from app.services import cadastre_service
    from app.services.legal import LEGAL_TASK_TEMPLATES

    case = db.get(Case, case_id)
    if not case:
        raise ValueError("Expediente no encontrado")
    p = db.get(Parcel, case.parcel_id) if case.parcel_id else None
    pasos: list[dict] = []

    # 1. Catastro
    if p is None:
        pasos.append({"clave": "catastro", "titulo": "Catastro", "estado": "no_disponible", "detalle": "El expediente no tiene parcela vinculada."})
    else:
        try:
            r = cadastre_service.enrich_parcel_ovc(db, p, ctx)
            db.commit()
            n = db.scalar(select(func.count()).select_from(Property).where(Property.parcel_id == p.id)) or 0
            pasos.append({
                "clave": "catastro", "titulo": "Catastro (datos públicos)",
                "estado": "ok" if r == "ok" else "sin_resultado" if r == "sin_datos" else "error",
                "detalle": f"{n} inmueble(s) en la parcela. Dirección: {p.address or 'no publicada'}." if r == "ok" else f"El Catastro respondió: {r}.",
                "url": f"https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCListaBienes.aspx?rc1={p.cadastral_ref[:7]}&rc2={p.cadastral_ref[7:14]}",
            })
        except SourceUnreachable as e:
            db.rollback()
            pasos.append({"clave": "catastro", "titulo": "Catastro (datos públicos)", "estado": "error", "detalle": f"El Catastro no responde ahora ({e}). Vuelve a intentarlo más tarde."})

    # 1 bis. Entorno: tipo de calle y comercios cercanos (OpenStreetMap)
    if p is not None and p.centroid is not None:
        from app.services.street import refresh_parcel_environment

        try:
            env = refresh_parcel_environment(db, p, ctx) or {}
            partes = [env.get("descripcion") or ""]
            if env.get("calle"):
                partes[0] += f" ({env['calle']})"
            partes.append(f"{env.get('comercios_100m', 0)} comercios y servicios a menos de 100 m")
            if env.get("esquina"):
                partes.append("hace esquina")
            pasos.append({"clave": "entorno", "titulo": "Calle y comercio de la zona (OpenStreetMap)", "estado": "ok" if env.get("nivel") else "sin_resultado", "detalle": "; ".join(partes) + "."})
        except Exception as e:  # nunca tumba la búsqueda
            pasos.append({"clave": "entorno", "titulo": "Calle y comercio de la zona (OpenStreetMap)", "estado": "error", "detalle": f"OpenStreetMap no responde ahora ({str(e)[:160]}). Vuelve a intentarlo más tarde."})

    # 1 bis. Metros cuadrados (Catastro) y estudio de mercado (Ministerio de Vivienda)
    from app.services.valuation import valuation

    valoracion = None
    try:
        valoracion = valuation(db, case)
        sup, mer = valoracion["superficie"], valoracion["mercado"]
        if sup.get("vivienda_m2"):
            det = f"{sup['vivienda_m2']} m² construidos de vivienda (≈ {sup['util_aprox_m2']} m² útiles)"
            if sup.get("viviendas", 0) > 1:
                det += f" en {sup['viviendas']} viviendas (≈ {sup['m2_por_vivienda']} m² cada una)"
            if sup.get("otros_usos"):
                det += "; además " + ", ".join(f"{o['uso'].lower()} {o['m2']} m²" for o in sup["otros_usos"])
            pasos.append({"clave": "superficie", "titulo": "Superficie (Catastro)", "estado": "ok", "detalle": det + "."})
        else:
            pasos.append({"clave": "superficie", "titulo": "Superficie (Catastro)", "estado": "sin_resultado", "detalle": sup.get("motivo") or "El Catastro no detalla la superficie de vivienda."})
        if mer.get("disponible"):
            v, cal = mer.get("venta") or {}, mer.get("calculo") or {}
            partes = []
            if v.get("eur_m2"):
                partes.append(f"{v['eur_m2']:.0f} €/m² ({v['ambito']}, {v['periodo']})")
            if cal.get("valor_mercado"):
                partes.append(f"valor de mercado ≈ {cal['valor_mercado']:,.0f} €".replace(",", "."))
            if cal.get("alquiler_mes"):
                partes.append(f"alquiler ≈ {cal['alquiler_mes']:,.0f} €/mes".replace(",", "."))
            pasos.append({"clave": "mercado", "titulo": "Precio de la zona y valor (Ministerio de Vivienda)", "estado": "ok", "detalle": "; ".join(partes) + ". Detalle en «Valor y superficie».", "url": (mer.get("fuentes") or [{}])[0].get("url")})
        else:
            pasos.append({"clave": "mercado", "titulo": "Precio de la zona y valor (Ministerio de Vivienda)", "estado": "no_disponible", "detalle": mer.get("motivo") or "; ".join(mer.get("avisos") or []) or "Sin datos del Ministerio para este municipio."})
    except Exception as e:  # el estudio de mercado nunca debe tumbar la búsqueda
        pasos.append({"clave": "mercado", "titulo": "Precio de la zona y valor (Ministerio de Vivienda)", "estado": "error", "detalle": f"No se pudo calcular ahora: {str(e)[:200]}"})

    # 2. Boletines oficiales
    anuncios = []
    if p is not None:
        conds = [OfficialNotice.case_id == case.id, OfficialNotice.matches.contains(cast([{"rc": p.cadastral_ref}], JSONB)), OfficialNotice.matches.contains(cast([{"parcel_id": str(p.id)}], JSONB))]
        anuncios = db.scalars(select(OfficialNotice).where(_or(*conds)).order_by(OfficialNotice.pub_date.desc()).limit(20)).all()
    total_anuncios = db.scalar(select(func.count()).select_from(OfficialNotice)) or 0
    pasos.append({
        "clave": "boletines", "titulo": "Boletines oficiales",
        "estado": "ok" if anuncios else "sin_resultado",
        "detalle": (f"{len(anuncios)} anuncio(s) citan este inmueble." if anuncios else f"Ninguno de los {total_anuncios} anuncios incorporados cita esta referencia catastral."),
        "items": [{"titulo": a.title[:200], "fecha": a.pub_date.isoformat(), "url": a.url_html} for a in anuncios],
    })

    # 3. Titularidad documentada
    titulares = db.execute(
        select(Person.id, Person.full_name, CaseParty.role, CaseParty.evidence_level)
        .join(CaseParty, CaseParty.person_id == Person.id)
        .where(CaseParty.case_id == case.id, Person.deleted_at.is_(None))
    ).all()
    verificada = bool(p) and bool(db.scalar(select(func.count()).select_from(Ownership).where(Ownership.parcel_id == p.id, Ownership.verification_status == "verificado_documental")))
    pasos.append({
        "clave": "titularidad", "titulo": "Titularidad",
        "estado": "ok" if verificada else "pendiente",
        "detalle": (
            f"{len(titulares)} persona(s) vinculadas; titularidad verificada con documento." if verificada
            else "Sin titularidad acreditada. El titular solo se conoce con la nota simple del Registro de la Propiedad (los datos del titular catastral están protegidos)."
        ),
        "items": [{"titulo": f"{t.full_name} · {t.role} · {t.evidence_level}"} for t in titulares],
    })

    # 4. Búsqueda web contextual sobre personas documentadas
    if not titulares:
        pasos.append({"clave": "web", "titulo": "Búsqueda de contacto en internet", "estado": "no_disponible", "detalle": "Se hará cuando haya un titular documentado: no se busca a nadie por coincidencias."})
    elif not web_enabled:
        pasos.append({"clave": "web", "titulo": "Búsqueda de contacto en internet", "estado": "no_disponible", "detalle": "Búsqueda web sin configurar (falta la clave de Brave Search y presupuesto)."})
    else:
        n = 0
        for t in titulares:
            try:
                n += run_contact_research(db, case.id, t.id, BASE_LEGAL_BUSQUEDA, ctx, actor_label)["results"]
            except (PermissionError, ValueError):
                continue
        pasos.append({"clave": "web", "titulo": "Búsqueda de contacto en internet", "estado": "ok" if n else "sin_resultado", "detalle": f"{n} resultado(s) añadidos a Contacto, pendientes de validar por una persona."})

    # 5. Tareas humanas
    creadas = []
    pendientes = {"nota_simple"} if not verificada else set()
    if not anuncios:
        pendientes.add("revision_edictos_boe")
    for kind in sorted(pendientes):
        existe = db.scalar(select(LegalTask.id).where(LegalTask.case_id == case.id, LegalTask.kind == kind, LegalTask.status != "cancelada"))
        if existe:
            continue
        t = LEGAL_TASK_TEMPLATES[kind]
        db.add(LegalTask(case_id=case.id, kind=kind, title=t["title"], instructions=t["instructions"], legal_basis=t["legal_basis"], official_url=t["official_url"], cost_estimate_eur=t["cost_estimate_eur"]))
        creadas.append(t["title"])
    pasos.append({
        "clave": "tareas", "titulo": "Siguientes pasos (personas)",
        "estado": "ok",
        "detalle": ("Tareas preparadas: " + "; ".join(creadas) + ". Están en «Tareas legales»; ninguna se ejecuta sola ni genera coste.") if creadas else "Las tareas necesarias ya estaban preparadas en «Tareas legales».",
    })

    recompute_case_scores(db, case)
    _, fac = commercial_breakdown(db, case)
    top = scoring.is_top(case.commercial_score)
    pasos.append({
        "clave": "oportunidad", "titulo": "★ Oportunidad top" if top else "Interés comercial",
        "estado": "ok",
        "detalle": f"Índice comercial {case.commercial_score:.0f}/100" + (" — oportunidad top: ubicación, tamaño y valor por encima de lo normal." if top else f" (la estrella se da desde {scoring.TOP_THRESHOLD}).")
        + " Lo que más suma: " + "; ".join(x["description"] for x in sorted(fac, key=lambda x: -x["points"])[:3] if x["points"] > 0) + ".",
    })
    audit.record(db, action="busqueda_completa", entity_type="case", entity_id=case.id, case_id=case.id, actor_label=actor_label or "usuario", summary="Búsqueda completa de titular y contacto: " + ", ".join(f"{x['clave']}={x['estado']}" for x in pasos))
    db.commit()
    return {"pasos": pasos, "valoracion": valoracion}


def refresh_opportunities(db: Session, ctx: QueryContext, only_missing: bool = True, limit: int = 500) -> dict:
    """Calcula calle y comercio (OSM) y valor (Ministerio) de los expedientes y recalcula su índice comercial.

    Solo usa fuentes gratuitas; cada expediente se guarda por separado para que un fallo no pierda el resto.
    """
    from datetime import date, timedelta

    from app.services.street import refresh_parcel_environment
    from app.services.valuation import valuation

    hoy = date.today()
    hechos = errores = sin_parcela = 0
    tops: list[str] = []
    cases = db.scalars(select(Case).where(Case.deleted_at.is_(None)).order_by(Case.created_at).limit(limit)).all()
    for c in cases:
        p = db.get(Parcel, c.parcel_id) if c.parcel_id else None
        if p is None or p.centroid is None:
            sin_parcela += 1
            continue
        try:
            env = (p.raw or {}).get("entorno")
            viejo = not env or not env.get("fecha") or date.fromisoformat(env["fecha"]) < hoy - timedelta(days=90)
            if viejo or not only_missing:
                refresh_parcel_environment(db, p, ctx)
            if not (p.raw or {}).get("valoracion") or not only_missing:
                valuation(db, c)
            recompute_case_scores(db, c)
            db.commit()
            hechos += 1
            if scoring.is_top(c.commercial_score):
                tops.append(c.code)
        except Exception:
            db.rollback()
            errores += 1
    return {"expedientes": hechos, "errores": errores, "sin_parcela": sin_parcela, "top": len(tops), "codigos_top": tops[:50]}

