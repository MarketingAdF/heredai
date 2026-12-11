"""Anuncios oficiales del BOE: extracción de campos y API (sin llamadas externas).

El texto de prueba reproduce el formato de los anuncios de abintestato e investigación patrimonial
con nombres, expedientes y referencias de prueba (no son datos reales).
"""
import pytest

from app.connectors.boe import classify_title, extract, iter_items, phase_of, text_lines
from app.services.notices import address_query, province_from

ABINTESTATO_XML = """<documento><texto>
<p>De acuerdo con lo dispuesto en el artículo 20 bis.3 de la Ley 33/2003 ... ha dictado el siguiente acuerdo de inicio:</p>
<p>Nº de Expediente: 202600000001</p>
<p>Causante: D. Nombre Apellido Prueba</p>
<p>Fecha Del Fallecimiento: El 1 De Enero De 2024</p>
<p>Lugar: Villaprueba (Salamanca).</p>
<p>Último Domicilio: c/ Mayor, n.º 9, Planta 1ª (Salamanca).</p>
<p>La Delegación ha tenido conocimiento ... por escrito de D. Otro Firmante, con NIF.: ***1234*Z, y</p>
<p>Los bienes que constan en el caudal de la herencia ... son los siguientes:</p>
<p>1. Finca rústica número 60 del polígono 1 al paraje de Prueba,</p>
<p>Referencia catastral: 37999A501000600000XW</p>
<p>2. Vivienda urbana en calle Mayor 9 de Salamanca</p>
<p>Referencia catastral: 9999901TL7399N0001AB</p>
<p>No constando la existencia de herederos legítimos, procede iniciar un expediente ...</p>
</texto></documento>"""

INVESTIGACION_XML = """<documento><texto>
<p>La Dirección General del Patrimonio del Estado ... el inicio de un procedimiento de investigación del siguiente inmueble:</p>
<p>Finca urbana sita en calle Prueba 2, del término municipal de Vigo (Pontevedra), y referencia catastral 9999902NG2799N0001QI. Sus linderos catastrales son:</p>
<p>-Norte: con la parcela de referencia catastral número 9999903NG2799N, sita en la calle Prueba nº 4.</p>
<p>Una vez publicado el anuncio en este medio, se enviará una copia ...</p>
</texto></documento>"""


def test_classify_and_phase():
    assert classify_title("Anuncio de la Delegación de Economía y Hacienda de Huelva, sobre acuerdo de incoación de procedimiento para declaración administrativa de heredero abintestato") == "abintestato"
    assert classify_title("Anuncio ... del acuerdo de inicio de un procedimiento de investigación de la posible titularidad de la Administración General del Estado") == "investigacion"
    assert classify_title("U.R. SUBASTAS GALICIA") is None
    assert phase_of("... sobre acuerdo de caducidad en procedimiento ... abintestato") == "caducidad"
    assert phase_of("... por la que se anuncia subasta pública al alza ... abintestato") == "subasta"
    assert province_from("Anuncio de la Delegación de Economía y Hacienda de Huelva, sobre acuerdo") == "21"
    assert province_from("Anuncio de la Delegación de Economía y Hacienda en A Coruña sobre") == "15"
    assert province_from("Anuncio de la Delegación de Economía y Hacienda en León, sobre") == "24"


def test_extract_abintestato_keeps_only_published_fields():
    d = extract("abintestato", text_lines(ABINTESTATO_XML))
    assert d["expediente"] == "202600000001"
    assert d["causante"] == "Nombre Apellido Prueba"
    assert "Villaprueba" in d["fallecimiento"]
    assert d["ultimo_domicilio"].startswith("c/ Mayor")
    assert d["referencias_catastrales"] == ["37999A501000600000XW", "9999901TL7399N0001AB"]
    assert len(d["bienes"]) == 2 and "Referencia catastral" in d["bienes"][0]
    flat = str(d)
    assert "Otro Firmante" not in flat and "1234" not in flat  # ni terceros ni identificadores


def test_extract_investigacion_excludes_neighbours():
    d = extract("investigacion", text_lines(INVESTIGACION_XML))
    assert d["referencias_catastrales"] == ["9999902NG2799N0001QI"]
    assert d["referencias_colindantes"] == ["9999903NG2799N"]
    assert len(d["bienes"]) == 1 and "linderos" not in d["bienes"][0].lower()


def test_address_query():
    assert address_query("Plaza de las Flores nº 16. Isla Cristina. Huelva", None) == ("Plaza de las Flores 16, Isla Cristina", "Isla Cristina", "16")
    assert address_query("c/ Sagunto, n.º 2, Planta 2ª Letra B (Salamanca).", None)[0] == "c/ Sagunto 2, Salamanca"
    assert address_query("Finca rústica parcela 3", None) is None


def test_iter_items_filters_sections():
    s = {"diario": [{"seccion": [
        {"codigo": "5B", "departamento": [{"codigo": "1", "nombre": "MINISTERIO DE HACIENDA", "item": {"identificador": "BOE-B-2026-1", "titulo": "Anuncio abintestato", "url_pdf": {"texto": "x.pdf"}, "url_html": "h"}}]},
        {"codigo": "3", "departamento": {"codigo": "2", "nombre": "OTRO", "item": [{"identificador": "BOE-A-2026-2", "titulo": "abintestato"}]}},
    ]}]}
    items = list(iter_items(s))
    assert [i["id"] for i in items] == ["BOE-B-2026-1"]
    assert items[0]["department"] == "MINISTERIO DE HACIENDA" and items[0]["url_pdf"] == "x.pdf"


@pytest.fixture(scope="module")
def notice(client):
    from datetime import date

    from app.core.db import SessionLocal
    from app.models import Parcel
    from app.models.notices import OfficialNotice

    with SessionLocal() as db:
        p = Parcel(cadastral_ref="NOTICETEST01AB", source="test", raw={}, abandonment_factors=[], is_residential=True, process_status="processed", address="Prueba aviso")
        db.add(p)
        db.flush()
        n = OfficialNotice(
            external_id="BOE-B-TEST-0001", pub_date=date(2026, 12, 1), kind="abintestato", phase="incoacion",
            title="Anuncio de prueba de abintestato", url_html="https://www.boe.es/diario_boe/txt.php?id=BOE-B-TEST-0001",
            province="37", data={"causante": "Nombre Apellido Prueba", "expediente": "202600000001", "bienes": ["Vivienda urbana"]},
            matches=[
                {"rc": "NOTICETEST01AB", "metodo": "referencia_publicada", "rustica": False, "parcel_id": str(p.id)},
                {"rc": "37999A50100060", "metodo": "referencia_publicada", "rustica": True},
                {"metodo": "ultimo_domicilio", "aviso": "Dirección no localizada con certeza"},
            ],
        )
        db.add(n)
        db.commit()
        return {"id": str(n.id), "parcel_id": str(p.id)}


def test_list_and_review(client, notice):
    r = client.get("/api/notices", params={"q": "BOE-B-TEST"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["total"] == 1 and d["items"][0]["kind_label"].startswith("Herencia")
    assert client.get("/api/notices", params={"q": "BOE-B-TEST", "urbanas": "true"}).json()["total"] == 1
    r = client.patch(f"/api/notices/{notice['id']}", json={"status": "revisado"})
    assert r.status_code == 200 and r.json()["status"] == "revisado"


def test_case_from_notice(client, notice):
    assert client.post(f"/api/notices/{notice['id']}/case", json={"match_index": 1}).status_code == 422  # rústica
    assert client.post(f"/api/notices/{notice['id']}/case", json={"match_index": 2}).status_code == 422  # sin localizar
    r = client.post(f"/api/notices/{notice['id']}/case", json={"match_index": 0})
    assert r.status_code == 200, r.text
    case_id = r.json()["case_id"]
    c = client.get(f"/api/cases/{case_id}").json()
    assert c["succession_status"] == "en_tramitacion"
    listed = client.get("/api/notices", params={"q": "BOE-B-TEST", "status": "expediente"}).json()
    assert listed["items"][0]["case_id"] == case_id
    from app.core.db import SessionLocal
    from app.models import Evidence

    with SessionLocal() as db:
        ev = db.query(Evidence).filter(Evidence.case_id == case_id, Evidence.kind == "anuncio_oficial").one()
        assert ev.evidence_level == "hecho_acreditado"
