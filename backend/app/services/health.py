"""Comprobación real de disponibilidad de cada integración (sin datos simulados)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy.orm import Session

from app.connectors.base import QueryContext, SourceError, SourceNoData
from app.connectors.cartociudad import CartoCiudad
from app.connectors.catastro_inspire import ATOM_CP, CatastroInspire
from app.connectors.catastro_ovc import CatastroOVC
from app.connectors.ign import IGNAdministrativeUnits
from app.core.config import get_settings
from app.models import DataSource

PROBE_LON, PROBE_LAT = -5.5672, 42.5993  # Plaza de Regla, León


def _probe(fn):
    t0 = datetime.now(timezone.utc)
    try:
        detail = fn()
        return "operativa", detail, (datetime.now(timezone.utc) - t0).total_seconds()
    except SourceNoData as e:  # el servicio responde (aunque sin dato en el punto de prueba)
        return "operativa", f"responde: {e.detail}", (datetime.now(timezone.utc) - t0).total_seconds()
    except SourceError as e:
        return ("bloqueada" if e.code == "SOURCE_UNREACHABLE" else "degradada"), str(e), (datetime.now(timezone.utc) - t0).total_seconds()
    except Exception as e:  # noqa: BLE001
        return "degradada", f"{type(e).__name__}: {e}", (datetime.now(timezone.utc) - t0).total_seconds()


def _simple_get(url: str, headers: dict | None = None) -> str:
    s = get_settings()
    r = httpx.get(url, timeout=s.http_timeout_s, headers={"User-Agent": s.http_user_agent, **(headers or {})})
    if r.status_code >= 400:
        raise SourceError("http", f"HTTP {r.status_code}")
    return f"HTTP {r.status_code}, {len(r.content)} bytes"


def check_all(db: Session) -> dict:
    ctx = QueryContext(actor="comprobacion_fuentes", purpose="salud de integraciones")

    def ign():
        c = IGNAdministrativeUnits(ctx)
        try:
            b = c.municipality("34072424089")
            return f"León: {b.name if b else 'sin datos'}"
        finally:
            c.close()

    def cartociudad():
        c = CartoCiudad(ctx)
        try:
            r = c.reverse(PROBE_LON, PROBE_LAT)
            return f"portal {r['label'] if r else '—'} RC {r.get('cadastral_ref') if r else '—'}"
        finally:
            c.close()

    def catastro_ovc():
        c = CatastroOVC(ctx)
        c.max_retries = 0
        try:
            return f"RC: {c.rc_at(PROBE_LON, PROBE_LAT)[:1]}"
        finally:
            c.close()

    def catastro_inspire():
        c = CatastroInspire(ctx)
        c.max_retries = 0
        try:
            r = c.request(ATOM_CP, {}, "ATOM_CP_salud")
            return f"ATOM {len(r.content)} bytes"
        finally:
            c.close()

    def boe():
        # La API exige cabecera Accept. El sumario del día puede no estar publicado aún
        # (o no haber BOE ese día): se prueba hoy y, si no existe, días anteriores.
        last = ""
        for back in range(4):
            d = (datetime.now() - timedelta(days=back)).strftime("%Y%m%d")
            try:
                return f"sumario {d}: " + _simple_get(f"https://www.boe.es/datosabiertos/api/boe/sumario/{d}", {"Accept": "application/json"})
            except SourceError as e:
                last = str(e)
                if "HTTP 404" not in last:
                    raise
        raise SourceError("boe", f"Sin sumarios recientes ({last})")

    probes = {
        "ign_au": ign,
        "cartociudad": cartociudad,
        "catastro_ovc": catastro_ovc,
        "catastro_inspire": catastro_inspire,
        "pnoa": lambda: _simple_get("https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/15/16260/20429.jpeg"),
        "ign_base": lambda: _simple_get("https://vt-mapabase.idee.es/files/styles/mapaBase_scn_color1_CNIG.json"),
        "ign_mdt": lambda: _simple_get("https://servicios.idee.es/wmts/mdt?request=GetCapabilities&service=WMTS"),
        "openfreemap": lambda: _simple_get("https://tiles.openfreemap.org/styles/liberty"),
        "boe": boe,
    }
    out = {}
    for key, fn in probes.items():
        status, detail, secs = _probe(fn)
        out[key] = {"status": status, "detail": detail[:300], "seconds": round(secs, 2)}
        ds = db.get(DataSource, key)
        if ds:
            ds.status, ds.last_check_at, ds.last_check_result = status, datetime.now(timezone.utc), detail[:1000]
    s = get_settings()
    for key, ok in (("anthropic", bool(s.anthropic_api_key)), ("brave_search", bool(s.brave_search_api_key))):
        ds = db.get(DataSource, key)
        if ds:
            ds.status = "configurada" if ok else "no_configurada"
            ds.last_check_at = datetime.now(timezone.utc)
        out[key] = {"status": "configurada" if ok else "no_configurada"}
    db.commit()
    return out
