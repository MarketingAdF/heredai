"""Integración de la API sobre una base de datos de pruebas separada.

No se hacen llamadas a servicios externos: las fichas se crean por referencia
catastral (registro local de la RC, sin rellenar datos que no se han consultado)."""
import io
from datetime import date

import pytest

RC = "9396307TN8199N"  # RC real (León) usada también en las capturas de fixtures


@pytest.fixture(scope="module")
def case(client):
    r = client.post("/api/cases", json={"cadastral_ref": RC, "title": "Prueba automatizada", "lon": -5.5688, "lat": 42.5986})
    assert r.status_code == 201, r.text
    return r.json()


def test_health(client):
    assert client.get("/api/health").json()["status"] == "ok"


def test_auth_required():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as anon:
        assert anon.get("/api/cases").status_code == 401


def test_wrong_password(client):
    r = client.post("/api/auth/login", data={"username": "admin@test.local", "password": "incorrecta"})
    assert r.status_code == 401


def test_me_and_seed(client):
    me = client.get("/api/auth/me").json()
    assert me["role"] == "admin"
    stages = client.get("/api/pipeline-stages").json()
    assert len(stages) == 16
    autos = {a["key"]: a for a in client.get("/api/automations").json()}
    # Las automatizaciones que generan coste vienen desactivadas.
    assert autos["analisis_imagenes_ia"]["enabled"] is False
    assert autos["busqueda_web"]["enabled"] is False


def test_create_case_and_duplicate(client, case):
    assert case["code"].startswith("EXP-")
    assert case["cadastral_ref"] == RC
    # El catastro no se ha consultado: no se inventan superficies ni años.
    detail = client.get(f"/api/cases/{case['id']}").json()
    assert detail["parcel"]["built_area_m2"] is None
    r = client.post("/api/cases", json={"cadastral_ref": RC})
    assert r.status_code == 409
    assert r.json()["detail"]["case_id"] == case["id"]


def test_notes_and_history(client, case):
    r = client.post(f"/api/cases/{case['id']}/notes", json={"body": "Visita exterior: persianas bajadas", "kind": "visita"})
    assert r.status_code == 201
    acts = client.get(f"/api/cases/{case['id']}/activity").json()
    assert any("Ficha creada" in (a.get("summary") or "") for a in acts)


def test_upload_photo_and_download(client, case):
    png = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000" "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")
    r = client.post(
        f"/api/cases/{case['id']}/attachments",
        files={"file": ("foto.png", io.BytesIO(png), "image/png")},
        data={"kind": "photo", "caption": "Fachada"},
    )
    assert r.status_code == 201, r.text
    att = r.json()
    got = client.get(f"/api/attachments/{att['id']}/content")
    assert got.status_code == 200 and got.content == png


def _person(name="Persona de prueba"):
    return {"full_name": name, "legal_basis": "Interés legítimo en la adquisición (art. 6.1.f RGPD)", "source_description": "Nota simple registral de prueba"}


def test_ownership_verified_requires_document(client, case):
    body = {"person": _person(), "source_key": "nota_simple", "consulted_at": date.today().isoformat(), "verification_status": "verificado_documental"}
    r = client.post(f"/api/cases/{case['id']}/ownerships", json=body)
    assert r.status_code == 422
    body["verification_status"] = "sin_verificar"
    r = client.post(f"/api/cases/{case['id']}/ownerships", json=body)
    assert r.status_code == 201, r.text
    pytest.person_id = r.json()["person_id"]


def test_death_requires_certificate(client, case):
    pid = pytest.person_id
    r = client.post(f"/api/persons/{pid}/life-status", json={"life_status": "fallecido_acreditado", "evidence_level": "indicio", "note": "Sin noticias del titular"})
    assert r.status_code == 422
    assert "NO es prueba de fallecimiento" in r.json()["detail"]
    r = client.post(f"/api/persons/{pid}/life-status", json={"life_status": "desconocido", "evidence_level": "pendiente", "note": "Pendiente de consulta"})
    assert r.status_code == 200


def test_legal_task_from_template(client, case):
    tpl = client.get("/api/legal-task-templates").json()
    assert "nota_simple" in tpl
    r = client.post(f"/api/cases/{case['id']}/legal-tasks", json={"kind": "nota_simple"})
    assert r.status_code == 201
    t = r.json()
    assert t["official_url"].startswith("https://")
    assert t["status"] in ("pendiente", "pending")


def test_dashboard_counts_real_records(client, case):
    d = client.get("/api/dashboard").json()
    assert d["kpis"]["cases"] >= 1


def test_map_endpoints(client, case):
    fc = client.get("/api/map/cases.geojson").json()
    assert any(f["properties"]["id"] == case["id"] for f in fc["features"])
    for layer, z, x, y in (("municipalities", 4, 7, 5), ("cells", 14, 7938, 6045), ("parcels", 16, 31753, 24181)):
        r = client.get(f"/api/tiles/{layer}/{z}/{x}/{y}.pbf")
        assert r.status_code == 200
        assert r.headers["content-type"] == "application/vnd.mapbox-vector-tile"
    assert client.get("/api/tiles/unknown/1/0/0.pbf").status_code == 404


def test_cost_automation_needs_budget(client):
    r = client.patch("/api/automations/analisis_imagenes_ia", json={"enabled": True})
    assert r.status_code == 412
    # Con presupuesto autorizado se permite activarla (y se vuelve a desactivar).
    assert client.put("/api/costs/budgets/ia", json={"monthly_limit_eur": 10, "daily_limit_eur": 1}).status_code == 200
    assert client.patch("/api/automations/analisis_imagenes_ia", json={"enabled": True}).status_code == 200
    assert client.patch("/api/automations/analisis_imagenes_ia", json={"enabled": False}).status_code == 200


def test_invalid_cron_rejected(client):
    assert client.patch("/api/automations/informe_diario", json={"cron": "no es cron"}).status_code == 422


def test_audit_log_records_actions(client, case):
    log = client.get("/api/audit-log").json()
    items = log["items"] if isinstance(log, dict) else log
    actions = {a["action"] for a in items}
    assert {"login", "crear", "titularidad", "tarea"} <= actions


def test_only_homes_non_residential_rejected(client):
    """HEREDAI solo gestiona viviendas: no se abren expedientes sobre parcelas no residenciales."""
    from app.core.db import SessionLocal
    from app.models import Parcel

    rc = "9396306TN8199N"  # RC real; aquí se marca como no residencial solo dentro de la BD de pruebas
    with SessionLocal() as db:
        db.add(Parcel(cadastral_ref=rc, source="test", raw={}, abandonment_factors=[], is_residential=False))
        db.commit()
    r = client.post("/api/cases", json={"cadastral_ref": rc})
    assert r.status_code == 422
    assert "solo gestiona viviendas" in r.json()["detail"]


def test_app_name(client):
    assert client.get("/api/health").json()["app"] == "HEREDAI"
