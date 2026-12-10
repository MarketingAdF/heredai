"""Clasificación de viviendas y cola de notas simples (BD de pruebas, sin llamadas externas).

Las parcelas de esta prueba se crean solo en la base de datos de pruebas para comprobar las reglas:
- ruina (todas las construcciones en ruina) se aparta y no admite nota simple;
- sin presupuesto «consultas_registrales» no se prepara ninguna nota (402);
- con presupuesto se crea expediente + tarea y, al completarla, se anota el gasto estimado.
"""
import pytest

PREFIX = "CLASIFTEST"


@pytest.fixture(scope="module")
def parcels(client):
    from app.core.db import SessionLocal
    from app.models import Building, Parcel

    spec = {
        "deteriorada": (45.0, "indicios_medios", ["declined"]),
        "ruina": (65.0, "indicios_altos", ["ruin"]),
        "media": (20.0, "indicios_bajos", ["functional"]),
        "normal": (5.0, "sin_indicios", ["functional"]),
    }
    ids = {}
    with SessionLocal() as db:
        for i, (name, (score, level, conds)) in enumerate(spec.items()):
            p = Parcel(cadastral_ref=f"{PREFIX}{i:02d}AB", source="test", raw={}, abandonment_factors=[], is_residential=True,
                       process_status="processed", abandonment_score=score, abandonment_level=level, abandonment_confidence=0.25,
                       n_buildings=len(conds), address=f"Prueba {name}")
            db.add(p)
            db.flush()
            for c in conds:
                db.add(Building(parcel_id=p.id, cadastral_ref=p.cadastral_ref, inspire_id=f"ES.TEST.{p.cadastral_ref}.{c}", condition_of_construction=c, source="test", raw={}))
            ids[name] = str(p.id)
        db.commit()
    return ids


def test_tiers(client, parcels):
    r = client.get("/api/classification", params={"q": PREFIX})
    assert r.status_code == 200, r.text
    d = r.json()
    tier = {it["id"]: it["tier"] for it in d["items"]}
    assert tier[parcels["deteriorada"]] == "prioritaria"
    assert tier[parcels["ruina"]] == "ruina"
    assert tier[parcels["media"]] == "revisar"
    assert tier[parcels["normal"]] == "sin_indicios"
    assert d["items"][0]["id"] == parcels["deteriorada"]  # las prioritarias van primero
    assert d["nota_simple_eur"] == pytest.approx(10.91)
    only = client.get("/api/classification", params={"q": PREFIX, "tier": "prioritaria"}).json()
    assert [it["id"] for it in only["items"]] == [parcels["deteriorada"]]


def test_threshold_is_adjustable(client, parcels):
    d = client.get("/api/classification", params={"q": PREFIX, "min_score": 15}).json()
    tier = {it["id"]: it["tier"] for it in d["items"]}
    assert tier[parcels["media"]] == "prioritaria"


def test_nota_simple_needs_budget(client, parcels):
    r = client.post("/api/classification/nota-simple", json={"parcel_ids": [parcels["deteriorada"]]})
    assert r.status_code == 402
    assert "consultas_registrales" in r.json()["detail"]


def test_nota_simple_queue_and_cost(client, parcels):
    assert client.put("/api/costs/budgets/consultas_registrales", json={"monthly_limit_eur": 50, "daily_limit_eur": 20}).status_code == 200
    r = client.post("/api/classification/nota-simple", json={"parcel_ids": [parcels["deteriorada"], parcels["ruina"]]})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["tasks_created"] == 1 and d["cases_created"] == 1
    assert d["skipped"][0]["reason"].startswith("el Catastro la registra en ruina")
    # Repetir no duplica la tarea
    again = client.post("/api/classification/nota-simple", json={"parcel_ids": [parcels["deteriorada"]]}).json()
    assert again["tasks_created"] == 0 and again["already_queued"] == 1

    item = next(it for it in client.get("/api/classification", params={"q": PREFIX}).json()["items"] if it["id"] == parcels["deteriorada"])
    assert item["case_id"] and item["nota_status"] == "pendiente"
    assert item["stage_label"] == "Titularidad pendiente"

    case = client.get(f"/api/cases/{item['case_id']}").json()
    task = next(t for t in case["legal_tasks"] if t["kind"] == "nota_simple")
    before = client.get("/api/costs").json()
    assert client.patch(f"/api/legal-tasks/{task['id']}", json={"status": "completada", "result": "Nota obtenida (prueba)"}).status_code == 200
    after = client.get("/api/costs").json()
    assert after != before


def test_store_properties_same_unit_twice(client):
    """El listado de una finca y el detalle de cada inmueble repiten la misma RC de 20 caracteres."""
    from app.core.db import SessionLocal
    from app.models import Property
    from app.services.cadastre_service import store_properties

    rc20 = "CLASIFTEST00AB0001XY"
    with SessionLocal() as db:
        store_properties(db, [{"cadastral_ref20": rc20, "use": "Residencial"}], "test")
        store_properties(db, [{"cadastral_ref20": rc20, "built_area_m2": 80.0}], "test")
        db.commit()
        pr = db.query(Property).filter_by(cadastral_ref20=rc20).one()
        assert pr.use == "Residencial" and pr.built_area_m2 == 80.0


def test_atom_retry_window():
    from datetime import datetime, timedelta, timezone

    from app.models import Municipality
    from app.services.crawler import _atom_attempt_due

    now = datetime.now(timezone.utc)
    assert _atom_attempt_due(Municipality(stats={}))
    assert not _atom_attempt_due(Municipality(stats={"atom_last_attempt_at": (now - timedelta(days=2)).isoformat()}))
    assert _atom_attempt_due(Municipality(stats={"atom_last_attempt_at": (now - timedelta(days=8)).isoformat()}))
