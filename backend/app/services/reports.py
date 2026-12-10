"""Informe diario. Todas las cifras proceden de consultas a la base de datos."""
from __future__ import annotations

import csv
import io
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Activity, Case, ContactLead, DailyReport, ExplorationCell, Municipality, Ownership, Parcel, PipelineStage, SourceQuery, Succession


def _range(d: date) -> tuple[datetime, datetime]:
    tz = ZoneInfo(get_settings().scheduler_timezone)
    start = datetime.combine(d, time.min, tz)
    return start, start + timedelta(days=1)


def build_daily(db: Session, d: date) -> dict:
    a, b = _range(d)
    cnt = lambda q: db.scalar(q) or 0  # noqa: E731
    in_day = lambda col: col.between(a, b)  # noqa: E731
    data = {
        "date": d.isoformat(),
        "parcels_processed": cnt(select(func.count()).select_from(Parcel).where(Parcel.process_status == "processed", in_day(Parcel.processed_at))),
        "parcels_discarded": cnt(select(func.count()).select_from(Parcel).where(Parcel.process_status == "discarded", in_day(Parcel.processed_at))),
        "cells_processed": cnt(select(func.count()).select_from(ExplorationCell).where(ExplorationCell.status == "done", in_day(ExplorationCell.processed_at))),
        "new_candidates": cnt(select(func.count()).select_from(Case).where(Case.origin == "rastreo_automatico", in_day(Case.created_at))),
        "new_cases_total": cnt(select(func.count()).select_from(Case).where(in_day(Case.created_at))),
        "cases_updated": cnt(select(func.count(func.distinct(Activity.case_id))).where(Activity.case_id.is_not(None), in_day(Activity.created_at))),
        "ownerships_verified": cnt(select(func.count()).select_from(Ownership).where(Ownership.verification_status == "verificado_documental", in_day(Ownership.updated_at))),
        "successions_pending": cnt(select(func.count()).select_from(Succession).where(Succession.status.in_(("sin_verificar", "desconocida")))),
        "new_contact_leads": cnt(select(func.count()).select_from(ContactLead).where(in_day(ContactLead.created_at))),
    }
    errs = db.execute(
        select(SourceQuery.source_key, func.count(), func.max(SourceQuery.error)).where(SourceQuery.ok.is_(False), in_day(SourceQuery.created_at)).group_by(SourceQuery.source_key)
    ).all()
    data["integration_errors"] = [{"source": s, "count": n, "last_error": (e or "")[:200]} for s, n, e in errs]
    top = db.execute(
        select(Case.code, Case.title, Case.commercial_score, Case.abandonment_level, PipelineStage.label)
        .join(PipelineStage, PipelineStage.id == Case.stage_id)
        .where(Case.deleted_at.is_(None), PipelineStage.is_terminal.is_(False))
        .order_by(Case.commercial_score.desc().nulls_last(), Case.abandonment_score.desc().nulls_last())
        .limit(10)
    ).all()
    data["priority_opportunities"] = [{"code": c, "title": t, "commercial_score": s, "abandonment_level": l, "stage": st} for c, t, s, l, st in top]
    nxt = []
    for m in db.scalars(select(Municipality).where(Municipality.research_active.is_(True))).all():
        st = m.stats or {}
        nxt.append({"municipality": m.name, "ine": m.ine_code, "area_pct": st.get("area_pct", 0), "next_cell": st.get("next_cell"), "cells_pending": st.get("cells_pending")})
    data["next_zones"] = nxt
    return data


def to_markdown(data: dict) -> str:
    L = [f"# Informe diario – {data['date']}", ""]
    L += [
        "| Indicador | Valor |",
        "|---|---|",
        f"| Celdas procesadas | {data['cells_processed']} |",
        f"| Parcelas procesadas | {data['parcels_processed']} |",
        f"| Parcelas descartadas | {data['parcels_discarded']} |",
        f"| Nuevas viviendas candidatas | {data['new_candidates']} |",
        f"| Expedientes creados (total) | {data['new_cases_total']} |",
        f"| Expedientes actualizados | {data['cases_updated']} |",
        f"| Titularidades verificadas | {data['ownerships_verified']} |",
        f"| Sucesiones pendientes de comprobar | {data['successions_pending']} |",
        f"| Nuevas vías de contacto | {data['new_contact_leads']} |",
        "",
        "## Oportunidades prioritarias",
    ]
    L += [f"- {o['code']} · {o['title']} · {o['stage']} · interés {o['commercial_score'] or '—'} · {o['abandonment_level'] or 'sin evaluar'}" for o in data["priority_opportunities"]] or ["- Ninguna"]
    L += ["", "## Errores de integración"]
    L += [f"- {e['source']}: {e['count']} error(es). Último: {e['last_error']}" for e in data["integration_errors"]] or ["- Ninguno"]
    L += ["", "## Próxima zona de rastreo"]
    for z in data["next_zones"]:
        nc = z["next_cell"]
        L.append(f"- {z['municipality']} ({z['ine']}): {z['area_pct']}% del término procesado; siguiente celda " + (f"anillo {nc['ring']}, sector {nc['sector']}" if nc else "—"))
    return "\n".join(L) + "\n"


def generate(db: Session, d: date | None = None) -> DailyReport:
    tz = ZoneInfo(get_settings().scheduler_timezone)
    d = d or (datetime.now(tz).date() - timedelta(days=1))
    data = build_daily(db, d)
    existing = db.scalar(select(DailyReport).where(DailyReport.report_date == d, DailyReport.scope == "global"))
    if existing:
        existing.data, existing.markdown = data, to_markdown(data)
        rep = existing
    else:
        rep = DailyReport(report_date=d, scope="global", data=data, markdown=to_markdown(data))
        db.add(rep)
    db.commit()
    return rep


def to_csv(data: dict) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["indicador", "valor"])
    for k, v in data.items():
        if not isinstance(v, (list, dict)):
            w.writerow([k, v])
    w.writerow([])
    w.writerow(["oportunidad", "titulo", "estado", "interes_comercial", "indicios_abandono"])
    for o in data.get("priority_opportunities", []):
        w.writerow([o["code"], o["title"], o["stage"], o["commercial_score"], o["abandonment_level"]])
    return buf.getvalue()
