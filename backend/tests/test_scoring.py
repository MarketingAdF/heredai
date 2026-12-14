"""Índices: comprobación de reglas (sin datos -> pendiente, nunca 'abandonado' solo por Catastro)."""
from datetime import date

import pytest

from app.services.scoring import abandonment_index, commercial_index, is_top, legal_complexity_index


def test_no_data_is_pending_review_not_zero_risk():
    r = abandonment_index(worst_condition=None, year_built=None, has_building_data=False)
    assert (r.score, r.level, r.confidence, r.needs_review) == (0, "pendiente_revision", 0.0, True)


def test_functional_recent_building_has_no_indications():
    r = abandonment_index(worst_condition="functional", year_built=date.today().year - 10, has_building_data=True)
    assert r.level == "sin_indicios"
    assert r.needs_review is True  # sin visita no se da nada por confirmado


def test_age_adds_points():
    old = abandonment_index(worst_condition=None, year_built=date.today().year - 90, has_building_data=True)
    mid = abandonment_index(worst_condition=None, year_built=date.today().year - 65, has_building_data=True)
    assert old.score == 10 and mid.score == 5


def test_cadastral_data_alone_caps_confidence():
    r = abandonment_index(worst_condition="ruin", year_built=1900, has_building_data=True)
    assert r.score >= 15
    assert r.confidence <= 0.35
    assert r.needs_review is True


def test_visits_prevail_and_raise_confidence():
    r = abandonment_index(worst_condition=None, year_built=None, has_building_data=True, visits=[{"score": 80}])
    assert r.confidence == 0.9
    assert r.needs_review is False
    assert r.level == "indicios_medios" or r.level == "indicios_altos"
    assert r.score == pytest.approx(56.0)


@pytest.mark.parametrize(
    "score_visit,expected",
    [(100, "indicios_altos"), (55, "indicios_medios"), (25, "indicios_bajos"), (5, "sin_indicios")],
)
def test_level_thresholds(score_visit, expected):
    r = abandonment_index(worst_condition=None, year_built=None, has_building_data=True, visits=[{"score": score_visit}])
    assert r.level == expected


def test_legal_index_unknown_owner_is_not_death():
    unknown, _ = legal_complexity_index("titularidad_desconocida", None)
    dead, _ = legal_complexity_index("titular_fallecido_acreditado", None)
    assert 0 < unknown < dead


def test_scores_bounded():
    v, _ = legal_complexity_index("titular_fallecido_acreditado", "yacente", n_owners=10, registry_discrepancy=True)
    assert 0 <= v <= 100


def test_commercial_margin_and_interest():
    v, f = commercial_index(
        built_area_m2=200, plot_area_m2=None, abandonment_score=40, estimated_price=100_000,
        potential_value=160_000, rehab_cost=0, acquisition_costs=0, has_contact=True, owner_interested=True,
    )
    codes = {x["code"] for x in f}
    assert {"superficie", "fuera_mercado", "margen", "contacto", "interes"} <= codes
    assert v == 61.0  # 10 superficie + 8 sin uso + 20 margen + 8 contacto + 15 interés


def test_commercial_street_and_top():
    base = dict(built_area_m2=320, plot_area_m2=None, abandonment_score=40, estimated_price=None, potential_value=None,
                rehab_cost=None, acquisition_costs=None, has_contact=False, owner_interested=False,
                market_value=450_000, market_trend_pct=8, condition="functional", ground_floor_commerce=True)
    v, f = commercial_index(**base, street={"nivel": "principal", "calle": "Gran Vía", "comercios_100m": 30, "esquina": True})
    assert v == 93.0 and is_top(v)
    v2, f2 = commercial_index(**base, priority=4, street={"nivel": "callejon", "calle": "Callejón", "comercios_100m": 30, "esquina": False})
    assert v2 == 55.0 and not is_top(v2) and any(x["code"] == "tope" for x in f2)


def test_commercial_without_data_is_zero():
    v, f = commercial_index(
        built_area_m2=None, plot_area_m2=None, abandonment_score=None, estimated_price=None,
        potential_value=None, rehab_cost=None, acquisition_costs=None, has_contact=False, owner_interested=False,
    )
    assert v == 0.0 and f == []
