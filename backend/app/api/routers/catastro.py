"""Consulta catastral, geocodificación y búsqueda global."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require
from app.connectors.base import QueryContext, SourceError
from app.connectors.cartociudad import CartoCiudad
from app.connectors.catastro_ovc import CatastroOVC, is_cadastral_ref, normalize_rc
from app.core.db import get_db
from app.models import Case, Municipality, Parcel, User
from app.services import cadastre_service

router = APIRouter(prefix="/api", tags=["catastro"])


def _ctx(user: User, purpose: str) -> QueryContext:
    return QueryContext(actor=user.email, purpose=purpose)


@router.get("/catastro/at")
def parcel_at(lon: float, lat: float, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Parcela en un punto. Cascada: BD local → Catastro → CartoCiudad (portal más cercano)."""
    return cadastre_service.lookup_at(db, lon, lat, _ctx(user, "consulta interactiva"))


@router.get("/catastro/parcel/{rc}")
def parcel_by_rc(rc: str, refresh: bool = False, db: Session = Depends(get_db), user: User = Depends(current_user)):
    rc14 = normalize_rc(rc)[:14]
    if not is_cadastral_ref(rc14):
        raise HTTPException(422, "Referencia catastral no válida")
    p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc14))
    steps = None
    if p is None or refresh or not p.n_buildings:
        lon = lat = None
        if p is None:
            ovc = CatastroOVC(_ctx(user, "consulta por referencia"))
            try:
                c = ovc.coords_of(rc14)
                if c:
                    lon, lat = c["lon"], c["lat"]
                    p = cadastre_service.ensure_parcel_stub(db, rc14, lon, lat, "catastro_ovc", c.get("address"))
                    db.commit()
            except SourceError as e:
                if p is None:
                    return {"parcel": None, "catastro_unreachable": e.code == "SOURCE_UNREACHABLE", "message": str(e)}
            finally:
                ovc.close()
        steps = cadastre_service.fetch_parcel_details(db, rc14, _ctx(user, "consulta por referencia"), lon, lat)
        p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc14))
    if p is None:
        return {"parcel": None, "message": "Referencia no encontrada"}
    unreachable = bool(steps) and all(str(v).startswith("error:SOURCE_UNREACHABLE") for v in steps.values())
    return {"parcel": cadastre_service.parcel_to_dict(db, p), "steps": steps, "catastro_unreachable": unreachable}


class RelayBody(BaseModel):
    kind: str  # Consulta_RCCOOR | Consulta_DNPRC
    payload: dict
    lon: float | None = None
    lat: float | None = None


@router.post("/catastro/relay")
def relay(body: RelayBody, db: Session = Depends(get_db), user: User = Depends(require("agent"))):
    """Recibe la respuesta ORIGINAL del Catastro obtenida por el navegador del usuario
    (CORS abierto en el servicio oficial) cuando el servidor no puede alcanzarlo."""
    try:
        return cadastre_service.ingest_relay(db, body.kind, body.payload, user.email, body.lon, body.lat)
    except SourceError as e:
        raise HTTPException(422, e.detail)
    except ValueError as e:
        raise HTTPException(422, str(e))


@router.get("/parcels/{parcel_id}")
def get_parcel(parcel_id: str, db: Session = Depends(get_db), _: User = Depends(current_user)):
    import uuid

    p = db.get(Parcel, uuid.UUID(parcel_id))
    if not p:
        raise HTTPException(404)
    return cadastre_service.parcel_to_dict(db, p)


@router.get("/search")
def search(q: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Buscador global: referencias catastrales, expedientes, municipios y direcciones."""
    q = q.strip()
    out: list[dict] = []
    if len(q) < 2:
        return out
    if is_cadastral_ref(q):
        rc = normalize_rc(q)
        p = db.scalar(select(Parcel).where(Parcel.cadastral_ref == rc[:14]))
        out.append({"type": "rc", "label": rc, "sublabel": (p.address if p else "Consultar en el Catastro"), "cadastral_ref": rc, "parcel_id": str(p.id) if p else None})
    for c in db.scalars(select(Case).where(Case.deleted_at.is_(None), or_(Case.code.ilike(f"%{q}%"), Case.title.ilike(f"%{q}%"))).limit(5)).all():
        out.append({"type": "case", "label": c.code, "sublabel": c.title, "case_id": str(c.id)})
    for m in db.scalars(select(Municipality).where(Municipality.name.ilike(f"{q}%")).order_by(Municipality.research_active.desc(), Municipality.name).limit(5)).all():
        from geoalchemy2.shape import to_shape

        out.append({"type": "municipality", "label": m.name, "sublabel": f"{m.province_name} · {m.ccaa_name}", "ine_code": m.ine_code, "bbox": list(to_shape(m.geom).bounds) if m.geom is not None else None, "research_active": m.research_active})
    if not is_cadastral_ref(q):
        cc = CartoCiudad(_ctx(user, "búsqueda de direcciones"))
        try:
            for c in cc.candidates(q, 6):
                if c["type"] in ("Municipio",):
                    continue
                out.append({"type": "address", "label": c["label"], "sublabel": f"{c.get('municipality') or ''} · {c.get('province') or ''} · {c['type']}", "lat": c["lat"], "lng": c["lng"], "cadastral_ref": c.get("cadastral_ref"), "id": c["id"], "ctype": c["type"]})
        except SourceError:
            out.append({"type": "error", "label": "Geocodificador CartoCiudad no disponible"})
        finally:
            cc.close()
    return out


@router.get("/geocode/find")
def geocode_find(id: str, type: str, user: User = Depends(current_user)):
    cc = CartoCiudad(_ctx(user, "búsqueda de direcciones"))
    try:
        return cc.find(id, type)
    except SourceError as e:
        raise HTTPException(502, str(e))
    finally:
        cc.close()
