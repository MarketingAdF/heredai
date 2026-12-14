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


TOP_THRESHOLD = 65  # a partir de aquí el expediente lleva estrella: «oportunidad top»
TOP_CAP_MOTIVOS = ("ruina", "callejon")  # con estas dos situaciones el índice no pasa de 55 (nunca es top)

CALLE_PUNTOS = {
    "principal": (22, "Avenida o calle principal: mucho paso de gente y coches"),
    "transitada": (15, "Calle de tránsito: paso frecuente"),
    "peatonal_comercial": (20, "Calle peatonal con mucho comercio"),
    "peatonal": (8, "Calle peatonal tranquila"),
    "barrio": (4, "Calle de barrio: poco paso"),
    "callejon": (-12, "Callejón, pasaje o vía de servicio: casi sin paso"),
}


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
    street: dict | None = None,
    ground_floor_commerce: bool = False,
    condition: str | None = None,
    market_value: float | None = None,
    market_trend_pct: float | None = None,
) -> tuple[float, list[dict]]:
    """Interés comercial (0-100): ubicación (paso de gente, comercio, esquina), tamaño, valor, estado y CRM.

    `built_area_m2` son los metros de vivienda (o los construidos si no hay detalle). `street` es el entorno de
    OpenStreetMap (services/street.py). Con ruina o callejón el índice se limita a 55: puede ser buen negocio,
    pero no una oportunidad top.
    """
    f: list[dict] = []
    tope = None
    # Ubicación
    if street and street.get("nivel") in CALLE_PUNTOS:
        pts, desc = CALLE_PUNTOS[street["nivel"]]
        f.append({"code": "calle", "points": pts, "description": desc + (f" ({street['calle']})" if street.get("calle") else "")})
        if street["nivel"] == "callejon":
            tope = "callejon"
    if street and street.get("comercios_100m") is not None:
        n = int(street["comercios_100m"])
        pts = 14 if n >= 25 else 9 if n >= 10 else 4 if n >= 4 else 0
        if pts:
            f.append({"code": "comercio", "points": pts, "description": f"{n} comercios y servicios a menos de 100 m"})
    if street and street.get("esquina"):
        f.append({"code": "esquina", "points": 5, "description": "Hace esquina: más fachada y visibilidad"})
    if ground_floor_commerce:
        f.append({"code": "bajo_comercial", "points": 6, "description": "El Catastro ya registra un local comercial"})
    # Tamaño
    if built_area_m2:
        pts = 14 if built_area_m2 >= 300 else 10 if built_area_m2 >= 150 else 6 if built_area_m2 >= 80 else 2
        f.append({"code": "superficie", "points": pts, "description": f"Superficie de vivienda {built_area_m2:.0f} m²"})
    if plot_area_m2 and plot_area_m2 >= 300:
        f.append({"code": "parcela", "points": 4, "description": f"Parcela de {plot_area_m2:.0f} m²"})
    # Valor y mercado
    if market_value:
        pts = 12 if market_value >= 400_000 else 8 if market_value >= 200_000 else 4 if market_value >= 100_000 else 0
        if pts:
            f.append({"code": "valor", "points": pts, "description": f"Valor de mercado estimado {market_value:,.0f} €".replace(",", ".")})
    if market_trend_pct is not None and market_trend_pct >= 5:
        f.append({"code": "tendencia", "points": 4, "description": f"Precio de la zona al alza (+{market_trend_pct:.1f} % en un año)"})
    # Estado
    if condition == "functional":
        f.append({"code": "estado", "points": 8, "description": "El Catastro la da por en buen estado"})
    elif condition == "ruin":
        f.append({"code": "estado", "points": -15, "description": "El Catastro la marca en ruina"})
        tope = tope or "ruina"
    if abandonment_score and abandonment_score >= 35:
        f.append({"code": "fuera_mercado", "points": 8, "description": "Indicios de vivienda sin uso (fuera del mercado)"})
    # Negocio y CRM
    if potential_value and estimated_price:
        cost = float(estimated_price) + float(rehab_cost or 0) + float(acquisition_costs or 0)
        if cost > 0:
            margin = (float(potential_value) - cost) / cost
            pts = 20 if margin >= 0.4 else 14 if margin >= 0.2 else 7 if margin >= 0.05 else 0
            if pts:
                f.append({"code": "margen", "points": pts, "description": f"Margen potencial estimado {margin * 100:.0f}%"})
    if has_contact:
        f.append({"code": "contacto", "points": 8, "description": "Vía de contacto validada"})
    if owner_interested:
        f.append({"code": "interes", "points": 15, "description": "Propiedad interesada en vender"})
    if priority:
        f.append({"code": "prioridad", "points": max(-20, min(20, priority * 5)), "description": f"Prioridad manual {priority}"})
    total = max(0.0, min(100.0, float(sum(x["points"] for x in f))))
    if tope and total > 55:
        f.append({"code": "tope", "points": 55 - total, "description": "Limitado a 55: " + ("callejón" if tope == "callejon" else "vivienda en ruina") + ", no puede ser oportunidad top"})
        total = 55.0
    return total, f


def is_top(commercial_score: float | None) -> bool:
    return commercial_score is not None and commercial_score >= TOP_THRESHOLD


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
