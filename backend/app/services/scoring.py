"""Tres índices SEPARADOS (nunca se mezclan):

A. Índice de indicios de desuso de la vivienda (0-100) + nivel + confianza.
B. Índice de complejidad jurídica pendiente de comprobar (0-100).
C. Índice de interés comercial (0-100).

Además, una puntuación de avance de la investigación (0-100).

Reglas de prudencia:
- Un indicio físico no equivale a desuso; una vivienda con aspecto descuidado puede
  estar habitada. El nivel indica "indicios", nunca una conclusión.
- Sin evidencia visual o de visita, la confianza se mantiene baja y se marca revisión.
- La ausencia de información nunca suma como indicio de fallecimiento o sucesión.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

LEVELS = ("sin_indicios", "indicios_bajos", "indicios_medios", "indicios_altos", "pendiente_revision")

CONDITION_POINTS = {
    "ruin": (55, "El Catastro registra la construcción en estado de ruina (INSPIRE conditionOfConstruction=ruin)"),
    "declined": (35, "El Catastro registra la construcción como deteriorada (conditionOfConstruction=declined)"),
    "demolished": (20, "El Catastro registra construcción demolida"),
}


@dataclass
class Factor:
    code: str
    points: float
    description: str
    source: str
    evidence_level: str = "indicio"

    def as_dict(self) -> dict:
        return self.__dict__.copy()


@dataclass
class AbandonmentResult:
    score: float
    level: str
    confidence: float
    needs_review: bool
    factors: list[Factor] = field(default_factory=list)


def abandonment_index(
    *,
    worst_condition: str | None,
    year_built: int | None,
    has_building_data: bool,
    image_analyses: list[dict] | None = None,
    visits: list[dict] | None = None,
) -> AbandonmentResult:
    """image_analyses: [{'score':0-100,'confidence':0-1,'source':..}] de IA validada o no.
    visits: [{'score':0-100}] observaciones humanas (máxima fiabilidad)."""
    factors: list[Factor] = []
    image_analyses = image_analyses or []
    visits = visits or []

    if not has_building_data and not image_analyses and not visits:
        return AbandonmentResult(0, "pendiente_revision", 0.0, True, [])

    if worst_condition and worst_condition in CONDITION_POINTS:
        pts, desc = CONDITION_POINTS[worst_condition]
        factors.append(Factor("estado_catastral", pts, desc, "catastro_inspire", "hecho_acreditado"))

    if year_built:
        age = date.today().year - year_built
        if age >= 85:
            factors.append(Factor("antiguedad", 10, f"Construcción de {year_built} ({age} años): antigüedad elevada", "catastro_inspire"))
        elif age >= 60:
            factors.append(Factor("antiguedad", 5, f"Construcción de {year_built} ({age} años)", "catastro_inspire"))

    base = sum(f.points for f in factors)
    confidence = 0.25 if factors else 0.15

    # Evidencia visual (IA): se pondera por su confianza.
    if image_analyses:
        w = sum(max(a.get("confidence", 0.5), 0.05) for a in image_analyses)
        vis = sum(a["score"] * max(a.get("confidence", 0.5), 0.05) for a in image_analyses) / w
        factors.append(Factor("analisis_imagen", round(vis * 0.6, 1), f"Análisis de {len(image_analyses)} imagen(es): puntuación visual media {vis:.0f}/100", "ia", "indicio"))
        base = base * 0.6 + vis * 0.6
        confidence = min(0.75, 0.35 + 0.1 * len(image_analyses))

    # Visitas presenciales: prevalecen.
    if visits:
        v = sum(x["score"] for x in visits) / len(visits)
        factors.append(Factor("visita", round(v, 1), f"{len(visits)} observación(es) presencial(es): {v:.0f}/100", "visita", "hecho_acreditado"))
        base = base * 0.3 + v * 0.7
        confidence = 0.9

    score = max(0.0, min(100.0, round(base, 1)))
    if score >= 60:
        level = "indicios_altos"
    elif score >= 35:
        level = "indicios_medios"
    elif score >= 15:
        level = "indicios_bajos"
    else:
        level = "sin_indicios"
    needs_review = not visits
    if score >= 15 and not image_analyses and not visits:
        # Solo datos catastrales: se exige revisión visual/humana antes de actuar.
        confidence = min(confidence, 0.35)
    return AbandonmentResult(score, level, round(confidence, 2), needs_review, factors)


LEGAL_POINTS = {
    "owner_status": {
        "titular_fallecido_acreditado": 40,
        "indicios_fallecimiento_pendientes": 20,
        "posible_sucesion": 25,
        "herencia_en_tramitacion": 30,
        "herencia_adjudicada": 10,
        "varios_titulares": 20,
        "titularidad_desconocida": 15,
        "informacion_insuficiente": 10,
        "titularidad_aparentemente_vigente": 0,
    },
    "succession_status": {
        "comunidad_hereditaria": 25,
        "en_tramitacion": 20,
        "yacente": 30,
        "sin_verificar": 10,
        "adjudicada": 5,
    },
}


def legal_complexity_index(owner_status: str | None, succession_status: str | None, n_owners: int = 0, registry_discrepancy: bool = False) -> tuple[float, list[dict]]:
    f: list[dict] = []
    p = LEGAL_POINTS["owner_status"].get(owner_status or "", 0)
    if p:
        f.append({"code": "situacion_titular", "points": p, "description": f"Situación del titular: {owner_status}"})
    p = LEGAL_POINTS["succession_status"].get(succession_status or "", 0)
    if p:
        f.append({"code": "sucesion", "points": p, "description": f"Situación sucesoria: {succession_status}"})
    if n_owners > 1:
        pts = min(20, 5 * n_owners)
        f.append({"code": "cotitulares", "points": pts, "description": f"{n_owners} titulares registrados"})
    if registry_discrepancy:
        f.append({"code": "discrepancia", "points": 15, "description": "Discrepancia catastral/registral pendiente"})
    return min(100.0, float(sum(x["points"] for x in f))), f


def commercial_index(
    *,
    built_area_m2: float | None,
    plot_area_m2: float | None,
    abandonment_score: float | None,
    estimated_price: float | None,
    potential_value: float | None,
    rehab_cost: float | None,
    acquisition_costs: float | None,
    has_contact: bool,
    owner_interested: bool,
    priority: int = 0,
) -> tuple[float, list[dict]]:
    f: list[dict] = []
    if built_area_m2:
        pts = 15 if built_area_m2 >= 150 else 10 if built_area_m2 >= 80 else 5
        f.append({"code": "superficie", "points": pts, "description": f"Superficie construida {built_area_m2:.0f} m²"})
    if plot_area_m2 and plot_area_m2 >= 300:
        f.append({"code": "parcela", "points": 5, "description": f"Parcela de {plot_area_m2:.0f} m²"})
    if abandonment_score and abandonment_score >= 35:
        f.append({"code": "fuera_mercado", "points": 10, "description": "Indicios de inmueble sin uso (posible oportunidad)"})
    if potential_value and estimated_price:
        cost = float(estimated_price) + float(rehab_cost or 0) + float(acquisition_costs or 0)
        if cost > 0:
            margin = (float(potential_value) - cost) / cost
            pts = 30 if margin >= 0.4 else 20 if margin >= 0.2 else 10 if margin >= 0.05 else 0
            if pts:
                f.append({"code": "margen", "points": pts, "description": f"Margen potencial estimado {margin * 100:.0f}%"})
    if has_contact:
        f.append({"code": "contacto", "points": 15, "description": "Vía de contacto validada"})
    if owner_interested:
        f.append({"code": "interes", "points": 25, "description": "Propiedad interesada en vender"})
    if priority:
        f.append({"code": "prioridad", "points": max(-20, min(20, priority * 5)), "description": f"Prioridad manual {priority}"})
    return max(0.0, min(100.0, float(sum(x["points"] for x in f)))), f


def research_progress(stage_key: str | None, has_catastro: bool, n_owner_records: int, has_contact: bool, open_tasks: int) -> float:
    s = 0
    if has_catastro:
        s += 25
    if n_owner_records:
        s += 30
    if has_contact:
        s += 25
    if stage_key in {"primer_contacto", "en_conversacion", "interesado_vender", "visita_pendiente", "oferta_realizada", "negociacion", "comprado"}:
        s += 20
    s -= min(10, open_tasks * 2)
    return float(max(0, min(100, s)))
