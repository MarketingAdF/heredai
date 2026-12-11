"""Motor de exploración territorial progresiva.

1. Centro urbano del municipio (núcleo principal según CartoCiudad o punto interior).
2. Anillos concéntricos de anchura `ring_width_m`.
3. Cada anillo se divide en sectores angulares (mínimo `sectors_per_ring`, y tantos como
   hagan falta para que cada celda tenga ~ring_width de arco => celdas ~cuadradas).
4. Celda = anillo ∩ sector ∩ término municipal. Orden: prioridad manual, luego del centro
   a la periferia y en sentido horario desde el norte.
5. Cada ejecución procesa las celdas pendientes siguientes respetando límites diarios y
   guarda el avance; al día siguiente continúa donde lo dejó. Nada se reprocesa salvo que
   se pida expresamente.
"""
from __future__ import annotations

import logging
import math
import time
import uuid
from datetime import datetime, timedelta, timezone

from geoalchemy2.elements import WKTElement
from geoalchemy2.shape import to_shape
from pyproj import Transformer
from shapely.geometry import MultiPolygon, Point, Polygon
from shapely.ops import transform
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext, SourceError, SourceUnreachable
from app.connectors.catastro_inspire import CatastroInspire, utm_epsg_for
from app.models import Case, ExplorationCell, Municipality, Parcel, PipelineStage
from app.services import audit, cadastre_service

log = logging.getLogger(__name__)


def _now():
    return datetime.now(timezone.utc)


def _to_multi(g) -> MultiPolygon | None:
    if g.is_empty:
        return None
    if isinstance(g, Polygon):
        return MultiPolygon([g])
    if isinstance(g, MultiPolygon):
        return g
    polys = [x for x in getattr(g, "geoms", []) if isinstance(x, Polygon)]
    return MultiPolygon(polys) if polys else None


def compute_cells(boundary_ll: MultiPolygon, center_ll: Point, ring_width_m: int, min_sectors: int) -> list[dict]:
    """Geometría pura (testeable): devuelve celdas en EPSG:4326 ordenadas centro→periferia."""
    epsg = utm_epsg_for(center_ll.x, center_ll.y)
    fwd = Transformer.from_crs(4326, epsg, always_xy=True).transform
    inv = Transformer.from_crs(epsg, 4326, always_xy=True).transform
    b = transform(fwd, boundary_ll)
    c = transform(fwd, center_ll)
    max_r = max(c.distance(Point(x, y)) for poly in b.geoms for x, y in poly.exterior.coords)
    n_rings = max(1, math.ceil(max_r / ring_width_m))
    cells: list[dict] = []
    order = 0
    for i in range(n_rings):
        r_in, r_out = i * ring_width_m, (i + 1) * ring_width_m
        annulus = c.buffer(r_out, 64)
        if r_in > 0:
            annulus = annulus.difference(c.buffer(r_in, 64))
        ring = annulus.intersection(b)
        if ring.is_empty:
            continue
        arc = 2 * math.pi * (r_in + r_out) / 2
        n_sec = max(min_sectors, math.ceil(arc / ring_width_m)) if i > 0 else min_sectors
        far = r_out * 1.5
        for s in range(n_sec):
            # rumbo desde el norte, sentido horario
            a0 = 2 * math.pi * s / n_sec
            a1 = 2 * math.pi * (s + 1) / n_sec
            steps = max(2, int((a1 - a0) / (math.pi / 36)) + 1)
            pts = [(c.x, c.y)] + [
                (c.x + far * math.sin(a0 + (a1 - a0) * k / steps), c.y + far * math.cos(a0 + (a1 - a0) * k / steps)) for k in range(steps + 1)
            ]
            wedge = Polygon(pts)
            cell = _to_multi(ring.intersection(wedge))
            if cell is None or cell.area < 100:
                continue
            ll = transform(inv, cell)
            cells.append(
                {
                    "ring": i,
                    "sector": s,
                    "order_index": order,
                    "geom": ll,
                    "center": ll.representative_point(),
                    "area_m2": cell.area,
                    "bearing_deg": math.degrees((a0 + a1) / 2),
                }
            )
            order += 1
    return cells


def plan_municipality(db: Session, m: Municipality, replace: bool = False) -> int:
    existing = db.scalar(select(func.count()).select_from(ExplorationCell).where(ExplorationCell.municipality_id == m.id))
    if existing and not replace:
        return existing
    if m.geom is None:
        raise ValueError("El municipio no tiene límite importado")
    if replace:
        done = db.scalar(select(func.count()).select_from(ExplorationCell).where(ExplorationCell.municipality_id == m.id, ExplorationCell.status == "done"))
        if done:
            raise ValueError("Ya hay celdas procesadas: no se replanifica para no perder el avance")
        db.execute(ExplorationCell.__table__.delete().where(ExplorationCell.municipality_id == m.id))
    boundary = to_shape(m.geom)
    center = to_shape(m.center) if m.center is not None else boundary.representative_point()
    cells = compute_cells(boundary, center, m.ring_width_m or 300, m.sectors_per_ring or 8)
    for c in cells:
        db.add(
            ExplorationCell(
                municipality_id=m.id,
                ring=c["ring"],
                sector=c["sector"],
                order_index=c["order_index"],
                geom=WKTElement(c["geom"].wkt, srid=4326),
                center=WKTElement(c["center"].wkt, srid=4326),
                area_m2=c["area_m2"],
            )
        )
    if m.coverage_status == "available":
        m.coverage_status = "pending"
    db.commit()
    return len(cells)


def reorder_from_center(db: Session, m: Municipality) -> int:
    """Reordena las celdas aún sin procesar por distancia al centro actual del municipio (p. ej.
    tras fijar a mano el casco histórico como punto de partida). Las celdas ya procesadas no se
    tocan, así no se pierde el avance; las demás se recorren del nuevo centro hacia fuera."""
    if m.center is None:
        return 0
    res = db.execute(
        text(
            """WITH orden AS (
                   SELECT e.id, ROW_NUMBER() OVER (ORDER BY ST_Distance(e.center::geography, m.center::geography), e.ring, e.sector) AS n
                   FROM exploration_cells e JOIN municipalities m ON m.id = e.municipality_id
                   WHERE e.municipality_id = :mid AND e.status <> 'done')
               UPDATE exploration_cells e SET order_index = orden.n FROM orden WHERE e.id = orden.id"""
        ),
        {"mid": m.id},
    )
    db.commit()
    return res.rowcount or 0


def _cell_bbox_utm(cell: ExplorationCell) -> tuple[tuple[float, float, float, float], int]:
    g = to_shape(cell.geom)
    c = g.representative_point()
    epsg = utm_epsg_for(c.x, c.y)
    fwd = Transformer.from_crs(4326, epsg, always_xy=True).transform
    return transform(fwd, g).bounds, epsg


def next_cells(db: Session, m: Municipality, limit: int) -> list[ExplorationCell]:
    return db.scalars(
        select(ExplorationCell)
        .where(ExplorationCell.municipality_id == m.id, ExplorationCell.status.in_(("pending", "error")), ExplorationCell.attempts < 3)
        .order_by(func.coalesce(ExplorationCell.priority_override, 0).desc(), ExplorationCell.order_index)
        .limit(limit)
    ).all()


LOCAL_CELLS_PER_RUN = 100_000  # sin límite práctico: el proceso local no consulta servicios externos


def _has_local_import(m: Municipality) -> bool:
    return bool((m.stats or {}).get("atom_imported_at"))


def _atom_attempt_due(m: Municipality, days: int = 7) -> bool:
    last = (m.stats or {}).get("atom_last_attempt_at")
    if not last:
        return True
    try:
        return datetime.fromisoformat(last) < _now() - timedelta(days=days)
    except ValueError:
        return True


def process_cell(db: Session, cell: ExplorationCell, m: Municipality, ctx: QueryContext, auto_case_threshold: float, actor_label: str = "rastreo") -> dict:
    t0 = time.monotonic()
    cell.status = "processing"
    cell.started_at = _now()
    cell.attempts += 1
    db.commit()
    if not _has_local_import(m):
        bbox, epsg = _cell_bbox_utm(cell)
        insp = CatastroInspire(ctx)
        try:
            parcels = list(insp.features_in_bbox("CadastralParcel", bbox, epsg))
            buildings = list(insp.features_in_bbox("Building", bbox, epsg))
        finally:
            insp.close()
        cadastre_service.upsert_parcels(db, parcels, "catastro_wfs", municipality_id=m.id)
        cadastre_service.upsert_buildings(db, buildings, "catastro_wfs")
        db.commit()
    # Asignar a la celda las parcelas cuyo punto interior cae dentro
    db.execute(
        text(
            """UPDATE parcels p SET cell_id = :cid, municipality_id = COALESCE(p.municipality_id, :mid)
               FROM exploration_cells c WHERE c.id = :cid AND p.cell_id IS NULL AND ST_Intersects(c.geom, p.centroid)"""
        ),
        {"cid": cell.id, "mid": m.id},
    )
    parcels = db.scalars(select(Parcel).where(Parcel.cell_id == cell.id, Parcel.process_status == "pending")).all()
    stage = db.scalar(select(PipelineStage).where(PipelineStage.key == "detectado"))
    found = residential = discarded = candidates = 0
    for p in parcels:
        found += 1
        cadastre_service.aggregate_parcel(db, p)
        if not p.n_buildings:
            p.process_status, p.discard_reason = "discarded", "sin construcciones registradas"
            discarded += 1
        elif not p.is_residential:
            p.process_status, p.discard_reason = "discarded", f"uso no residencial ({p.land_use or 'desconocido'})"
            discarded += 1
        else:
            residential += 1
            r = cadastre_service.score_parcel(db, p)
            p.process_status = "processed"
            if r.score >= auto_case_threshold and stage is not None:
                exists = db.scalar(select(Case.id).where(Case.parcel_id == p.id))
                if not exists:
                    candidates += 1
                    case = create_case_for_parcel(db, p, stage, origin="rastreo_automatico")
                    audit.record(db, action="crear", entity_type="case", entity_id=case.id, case_id=case.id, actor_label=actor_label,
                                 summary=f"Expediente creado automáticamente: indicios {r.level} ({r.score:.0f}/100, confianza {r.confidence:.0%})")
        p.processed_at = _now()
    cell.parcels_found = found
    cell.parcels_residential = residential
    cell.parcels_discarded = discarded
    cell.candidates = candidates
    cell.status = "done"
    cell.processed_at = _now()
    cell.duration_s = time.monotonic() - t0
    cell.last_error = None
    db.commit()
    return {"parcels": found, "residential": residential, "discarded": discarded, "candidates": candidates}


def next_case_code(db: Session) -> str:
    year = datetime.now().year
    n = db.scalar(select(func.count()).select_from(Case).where(Case.code.like(f"EXP-{year}-%"))) or 0
    while True:
        n += 1
        code = f"EXP-{year}-{n:06d}"
        if not db.scalar(select(Case.id).where(Case.code == code)):
            return code


def create_case_for_parcel(db: Session, p: Parcel, stage: PipelineStage, origin: str = "manual", created_by=None, title: str | None = None) -> Case:
    case = Case(
        code=next_case_code(db),
        title=title or (p.address or f"Parcela {p.cadastral_ref}"),
        parcel_id=p.id,
        municipality_id=p.municipality_id,
        stage_id=stage.id,
        origin=origin,
        abandonment_score=p.abandonment_score,
        abandonment_level=p.abandonment_level,
        abandonment_confidence=p.abandonment_confidence,
        created_by=getattr(created_by, "id", None),
    )
    db.add(case)
    db.flush()
    return case


def refresh_municipality_stats(db: Session, m: Municipality) -> dict:
    q = lambda *conds: db.scalar(select(func.count()).select_from(ExplorationCell).where(ExplorationCell.municipality_id == m.id, *conds)) or 0  # noqa: E731
    total = q()
    done = q(ExplorationCell.status == "done")
    err = q(ExplorationCell.status == "error")
    area_total = db.scalar(select(func.coalesce(func.sum(ExplorationCell.area_m2), 0)).where(ExplorationCell.municipality_id == m.id)) or 0
    area_done = db.scalar(select(func.coalesce(func.sum(ExplorationCell.area_m2), 0)).where(ExplorationCell.municipality_id == m.id, ExplorationCell.status == "done")) or 0
    pc = lambda st: db.scalar(select(func.count()).select_from(Parcel).where(Parcel.municipality_id == m.id, Parcel.process_status == st)) or 0  # noqa: E731
    avg = db.scalar(select(func.avg(ExplorationCell.duration_s)).where(ExplorationCell.municipality_id == m.id, ExplorationCell.status == "done"))
    nxt = next_cells(db, m, 1)
    stats = dict(m.stats or {})
    stats.update(
        {
            "cells_total": total,
            "cells_done": done,
            "cells_error": err,
            "cells_pending": total - done,
            "area_pct": round(100 * float(area_done) / float(area_total), 2) if area_total else 0,
            "parcels_pending": pc("pending"),
            "parcels_processed": pc("processed"),
            "parcels_discarded": pc("discarded"),
            "parcels_error": pc("error"),
            "avg_cell_seconds": round(float(avg), 1) if avg else None,
            "eta_hours": round(float(avg) * (total - done) / 3600, 1) if avg else None,
            "next_cell": {"ring": nxt[0].ring, "sector": nxt[0].sector, "order": nxt[0].order_index} if nxt else None,
        }
    )
    m.stats = stats
    if total and done == total:
        m.coverage_status = "processed"
    elif done or err:
        m.coverage_status = "processing"
    db.commit()
    return stats


def run_daily(db: Session, ctx: QueryContext, max_cells_per_municipality: int = 20, auto_case_threshold: float = 35, only_ine: str | None = None) -> dict:
    """Ejecución diaria: recorre los municipios activos por prioridad."""
    q = select(Municipality).where(Municipality.research_active.is_(True)).order_by(Municipality.priority.desc(), Municipality.name)
    if only_ine:
        q = select(Municipality).where(Municipality.ine_code == only_ine)
    summary: dict = {"municipalities": {}, "errors": []}
    for m in db.scalars(q).all():
        if m.cadastre_regime != "comun":
            summary["municipalities"][m.ine_code] = {"skipped": f"régimen {m.cadastre_regime}: conector foral pendiente"}
            continue
        plan_municipality(db, m)
        res = {"cells": 0, "parcels": 0, "residential": 0, "discarded": 0, "candidates": 0, "errors": 0}
        # Vía preferente: descarga ATOM completa del municipio (una vez; se reintenta como mucho cada 7 días).
        if not _has_local_import(m) and _atom_attempt_due(m):
            try:
                res["atom"] = import_municipality_atom(db, m, ctx)
            except SourceError as e:
                db.rollback()
                res["atom"] = {"error": str(e)[:300]}
            stats = dict(m.stats or {})
            stats["atom_last_attempt_at"] = _now().isoformat()
            m.stats = stats
            db.commit()
        # Con la descarga ATOM, el proceso es local (sin peticiones al Catastro): se procesa todo lo pendiente.
        limit = LOCAL_CELLS_PER_RUN if _has_local_import(m) else max_cells_per_municipality
        res["mode"] = "local_atom" if _has_local_import(m) else "wfs"
        for cell in next_cells(db, m, limit):
            try:
                r = process_cell(db, cell, m, ctx, auto_case_threshold)
                res["cells"] += 1
                for k in ("parcels", "residential", "discarded", "candidates"):
                    res[k] += r[k]
            except SourceError as e:
                db.rollback()
                db.execute(update(ExplorationCell).where(ExplorationCell.id == cell.id).values(status="error", last_error=str(e)[:1000]))
                db.commit()
                res["errors"] += 1
                summary["errors"].append({"municipality": m.ine_code, "cell": f"{cell.ring}/{cell.sector}", "error": str(e)})
                if isinstance(e, SourceUnreachable):
                    break  # servicio caído o bloqueando: no insistir hoy
        m.last_run_at = _now()
        db.commit()
        res["stats"] = refresh_municipality_stats(db, m)
        summary["municipalities"][m.ine_code] = res
    return summary


def import_municipality_atom(db: Session, m: Municipality, ctx: QueryContext) -> dict:
    """Importación completa del municipio desde las descargas ATOM INSPIRE del Catastro
    (parcelas + edificios). Vía preferente: una descarga por municipio y tema."""
    insp = CatastroInspire(ctx)
    center = to_shape(m.center) if m.center is not None else to_shape(m.geom).representative_point()
    epsg = utm_epsg_for(center.x, center.y)
    out: dict = {}
    try:
        cp = insp.municipality_zip_url(m.province_code, m.name, "CP", m.cadastre_code)
        bu = insp.municipality_zip_url(m.province_code, m.name, "BU", m.cadastre_code)
        if not cp:
            raise SourceError("catastro_inspire", f"No se encontró {m.name} en el feed ATOM de la provincia {m.province_code}")
        url, code = cp
        if code and not m.cadastre_code:
            m.cadastre_code = code
        batch: list[dict] = []
        n = 0
        for f in insp.download_municipality(url, "CadastralParcel", epsg):
            batch.append(f)
            if len(batch) >= 1000:
                n += cadastre_service.upsert_parcels(db, batch, "catastro_atom", municipality_id=m.id)
                db.commit()
                batch = []
        if batch:
            n += cadastre_service.upsert_parcels(db, batch, "catastro_atom", municipality_id=m.id)
        out["parcels"] = n
        if bu:
            batch, n = [], 0
            for f in insp.download_municipality(bu[0], "Building", epsg):
                batch.append(f)
                if len(batch) >= 1000:
                    n += cadastre_service.upsert_buildings(db, batch, "catastro_atom")
                    db.commit()
                    batch = []
            if batch:
                n += cadastre_service.upsert_buildings(db, batch, "catastro_atom")
            out["buildings"] = n
    finally:
        insp.close()
    stats = dict(m.stats or {})
    stats["atom_imported_at"] = _now().isoformat()
    stats["atom_counts"] = out
    m.stats = stats
    db.commit()
    return out
