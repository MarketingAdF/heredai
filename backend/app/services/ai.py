"""Análisis de imágenes con IA multimodal (Claude) para indicios físicos de desuso de viviendas.

- Imagen: recorte de la ortofoto PNOA (IGN, WMS oficial) centrado en la parcela.
  Opcionalmente, fotografías propias subidas al expediente.
- Salida JSON estructurada (output_config.format) y validada.
- Coste estimado registrado en `cost_entries`; sin presupuesto autorizado NO se ejecuta.
- La IA describe indicios observables; NUNCA concluye que una vivienda está en desuso.
"""
from __future__ import annotations

import base64
import json
import logging
from datetime import datetime, timezone

from geoalchemy2.shape import to_shape
from pyproj import Transformer
from sqlalchemy.orm import Session

from app.connectors.base import HttpSource, QueryContext
from app.core.config import get_settings
from app.models import Attachment, Evidence, Parcel
from app.services import costs
from app.services.storage import get_storage

log = logging.getLogger(__name__)

PNOA_WMS = "https://www.ign.es/wms-inspire/pnoa-ma"
# USD por millón de tokens (entrada, salida) – tabla oficial de precios (actualizar si cambia)
PRICES_USD = {"claude-opus-5-5": (4.0, 20.0), "claude-sonnet-5-5": (2.0, 10.0), "claude-haiku-5-5": (0.10, 0.50)}

SCHEMA = {
    "type": "object",
    "properties": {
        "image_usable": {"type": "boolean"},
        "score": {"type": "integer", "description": "0-100: intensidad de indicios físicos visibles"},
        "confidence": {"type": "number", "description": "0-1"},
        "signals": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "signal": {"type": "string", "enum": ["tejado_danado", "vegetacion_excesiva", "parcela_sin_mantenimiento", "derrumbe_parcial", "fachada_deteriorada", "ventanas_tapiadas", "discrepancia_cartografica", "otro"]},
                    "description": {"type": "string"},
                },
                "required": ["signal", "description"],
                "additionalProperties": False,
            },
        },
        "summary": {"type": "string"},
        "limitations": {"type": "string"},
    },
    "required": ["image_usable", "score", "confidence", "signals", "summary", "limitations"],
    "additionalProperties": False,
}

PROMPT = (
    "Eres un analista de imagen aérea. Analiza la ortofoto (vista cenital) de una parcela catastral "
    "española con uso residencial. Describe únicamente indicios físicos VISIBLES de falta de mantenimiento: tejados "
    "hundidos o con huecos, vegetación que invade construcciones o patios, construcciones parcialmente "
    "derruidas, parcela sin cuidar, o discrepancias entre lo construido y la huella catastral indicada. "
    "No afirmes que la vivienda está en desuso, abandonada ni vacía: solo indicios observables. Si la imagen no "
    "permite valorar (sombras, resolución, árboles), marca image_usable=false y baja la confianza. "
    "Datos catastrales públicos de contexto: {ctx}"
)


class PNOAImagery(HttpSource):
    key = "pnoa"
    min_interval_s = 0.5

    def parcel_image(self, parcel: Parcel, size_px: int = 768, margin_m: float = 25) -> bytes:
        g = to_shape(parcel.geom) if parcel.geom is not None else to_shape(parcel.centroid).buffer(0.0003)
        fwd = Transformer.from_crs(4326, 3857, always_xy=True)
        minx, miny = fwd.transform(g.bounds[0], g.bounds[1])
        maxx, maxy = fwd.transform(g.bounds[2], g.bounds[3])
        side = max(maxx - minx, maxy - miny) + 2 * margin_m
        cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
        bbox = (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2)
        r = self.request(
            PNOA_WMS,
            {
                "SERVICE": "WMS",
                "VERSION": "1.3.0",
                "REQUEST": "GetMap",
                "LAYERS": "OI.OrthoimageCoverage",
                "STYLES": "",
                "CRS": "EPSG:3857",
                "BBOX": ",".join(f"{v:.2f}" for v in bbox),
                "WIDTH": size_px,
                "HEIGHT": size_px,
                "FORMAT": "image/jpeg",
            },
            "PNOA_GetMap",
        )
        if not r.headers.get("content-type", "").startswith("image/"):
            raise ValueError(f"PNOA no devolvió imagen: {r.text[:200]}")
        return r.content


def ai_enabled() -> bool:
    return bool(get_settings().anthropic_api_key)


def analyze_parcel_image(db: Session, parcel: Parcel, ctx: QueryContext, case_id=None, image: bytes | None = None, image_label: str = "PNOA máxima actualidad (IGN)") -> Evidence:
    import anthropic

    s = get_settings()
    if not s.anthropic_api_key:
        raise RuntimeError("ANTHROPIC_API_KEY no configurada")
    model = s.ai_vision_model
    pin, pout = PRICES_USD.get(model, (4.0, 20.0))
    # Estimación previa (~1.600 tokens de imagen + texto, ~600 de salida) para el control de presupuesto
    costs.check_budget(db, "ia", (2500 * pin + 1500 * pout) / 1e6 * s.usd_to_eur)

    if image is None:
        src = PNOAImagery(ctx)
        try:
            image = src.parcel_image(parcel)
        finally:
            src.close()
    key, sha = get_storage().put(image, f"{parcel.cadastral_ref}_pnoa.jpg", "image/jpeg", prefix="evidence")
    att = Attachment(case_id=case_id, parcel_id=parcel.id, kind="photo", filename=f"{parcel.cadastral_ref}_ortofoto.jpg", content_type="image/jpeg", size_bytes=len(image), sha256=sha, storage_key=key, caption=image_label)
    db.add(att)
    db.flush()

    context = json.dumps(
        {"rc": parcel.cadastral_ref, "superficie_parcela_m2": parcel.area_m2, "construcciones": parcel.n_buildings, "año": parcel.year_built, "estado_catastral": parcel.worst_condition},
        ensure_ascii=False,
    )
    client = anthropic.Anthropic(api_key=s.anthropic_api_key)
    resp = client.beta.messages.create(
        model=model,
        max_tokens=4000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        messages=[
            {
                "role": "user",
                "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.standard_b64encode(image).decode()}},
                    {"type": "text", "text": PROMPT.format(ctx=context)},
                ],
            }
        ],
    )
    cost_usd = (resp.usage.input_tokens * pin + resp.usage.output_tokens * pout) / 1e6
    costs.add_cost(db, "ia", f"anthropic:{model}", cost_usd * s.usd_to_eur, f"Análisis de imagen parcela {parcel.cadastral_ref}", units=resp.usage.input_tokens + resp.usage.output_tokens, unit_label="tokens", case_id=case_id, job_run_id=ctx.job_run_id)
    if resp.stop_reason == "refusal":
        raise RuntimeError("El modelo declinó el análisis de la imagen")
    text = next((b.text for b in resp.content if b.type == "text"), "")
    data = json.loads(text)
    usable = bool(data.get("image_usable"))
    ev = Evidence(
        case_id=case_id,
        parcel_id=parcel.id,
        kind="ia_analisis",
        source_key="anthropic",
        url=PNOA_WMS,
        attachment_id=att.id,
        observed_at=None,  # la fecha de vuelo PNOA se consulta en el visor de metadatos del IGN
        summary=data.get("summary", ""),
        data=(data | {"model": model, "image_source": image_label}) if usable else (data | {"model": model, "image_source": image_label, "score_ignored": True}),
        evidence_level="indicio",
        confidence=float(data.get("confidence", 0)) if usable else 0.0,
    )
    if not usable:
        ev.data.pop("score", None)
    db.add(ev)
    db.flush()
    return ev
