"""Parsers de fuentes oficiales, probados contra respuestas REALES capturadas
(ver tests/fixtures/MANIFEST.json: URL, estado HTTP y fecha de captura)."""
import json

import pytest
from shapely.geometry import Point, shape

from app.connectors.base import SourceNoData
from app.connectors.cartociudad import _normalize
from app.connectors.catastro_ovc import is_cadastral_ref, normalize_rc, parse_dnprc, parse_rccoor
from app.connectors.ign import parse_au_geojson
from app.connectors.inspire_gml import iter_features

from .conftest import load_fixture


def test_manifest_documents_every_fixture():
    from .conftest import FIXTURES

    manifest = json.loads(load_fixture("MANIFEST.json"))
    names = {p.name for p in FIXTURES.iterdir() if p.name not in ("MANIFEST.json", "README.md")}
    assert names == set(manifest)
    for meta in manifest.values():
        assert meta["url"].startswith("https://")
        assert meta["status"] == 200
        assert meta["captured_at"]


# ---------------- Catastro OVC (JSON) ----------------

def test_rccoor_returns_reference_and_address():
    out = parse_rccoor(json.loads(load_fixture("ovc_rccoor_cervantes2_leon.json")))
    assert len(out) == 1
    r = out[0]
    assert r["cadastral_ref"] == "9396809TN8199N"
    assert "CERVANTES" in r["address"] and "LEON" in r["address"]
    assert r["lon"] == pytest.approx(-5.5691, abs=1e-3)
    assert r["lat"] == pytest.approx(42.5988, abs=1e-3)


def test_rccoor_error_16_is_no_data_not_invented():
    with pytest.raises(SourceNoData) as e:
        parse_rccoor(json.loads(load_fixture("ovc_rccoor_error16_calle.json")))
    assert "16" in str(e.value)


def test_dnprc_list_mode_reads_units_and_economic_block():
    out = parse_dnprc(json.loads(load_fixture("ovc_dnprc_9396307TN8199N.json")))
    assert out["list_only"] is True
    props = out["properties"]
    assert len(props) == 22
    assert all(p["cadastral_ref14"] == "9396307TN8199N" and len(p["cadastral_ref20"]) == 20 for p in props)
    uses = [p["use"] for p in props]
    assert uses.count("Residencial") == 9
    assert uses.count("Almacen-Estacionamiento") == 8
    assert uses.count("Comercial") == 5
    # La suma de superficies de la lista coincide con la superficie oficial del edificio INSPIRE.
    assert sum(p["built_area_m2"] for p in props) == pytest.approx(2344.0)
    first = props[0]
    assert first["cadastral_ref20"] == "9396307TN8199N0001IE"
    assert first["postal_code"] == "24003"
    assert first["year_built"] == 1900
    assert first["built_area_m2"] == 30.0


def test_rc_helpers():
    assert normalize_rc(" 9396307tn8199n ") == "9396307TN8199N"
    assert is_cadastral_ref("9396307TN8199N")
    assert is_cadastral_ref("9396307TN8199N0001IE")
    assert not is_cadastral_ref("02800170766")  # referencia foral (Álava): formato distinto
    assert not is_cadastral_ref("CALLE ANCHA")


# ---------------- Catastro INSPIRE (GML) ----------------

def test_inspire_parcel_gml():
    items = list(iter_features(load_fixture("wfs_cp_9396307TN8199N.gml"), "CadastralParcel"))
    assert len(items) == 1
    p = items[0]
    assert p["cadastral_ref"] == "9396307TN8199N"
    assert p["area_m2"] == 598.0
    g = p["geometry"]
    assert g.geom_type == "MultiPolygon" and g.is_valid
    assert g.centroid.x == pytest.approx(-5.5688, abs=1e-3)
    assert g.centroid.y == pytest.approx(42.5986, abs=1e-3)


def test_inspire_building_gml():
    items = list(iter_features(load_fixture("wfs_bu_9396307TN8199N.gml"), "Building"))
    assert len(items) == 1
    b = items[0]
    assert b["inspire_id"] == "ES.SDGC.BU.9396307TN8199N"
    assert b["condition_of_construction"] == "functional"
    assert b["year_built"] == 1900
    assert b["current_use"] == "1_residential"
    assert b["n_dwellings"] == 9
    assert b["n_building_units"] == 22
    assert b["official_area_m2"] == 2344.0
    assert b["geometry"].is_valid


# ---------------- IGN (límites municipales) ----------------

def test_ign_au_geojson():
    out = parse_au_geojson(json.loads(load_fixture("ign_au_lugo.geojson")))
    assert len(out) == 1
    m = out[0]
    assert (m.ine_code, m.name, m.province_code) == ("27028", "Lugo", "27")
    assert m.ccaa_code == "12" and m.national_code == "34122727028"
    g = shape(m.geometry)
    assert g.is_valid and g.area > 0
    assert g.contains(Point(-7.5560, 43.0097))  # Plaza Mayor de Lugo


# ---------------- CartoCiudad ----------------

def test_cartociudad_candidates_separate_foral_refs():
    cands = [_normalize(c) for c in json.loads(load_fixture("cartociudad_candidates_calle_ancha_leon.json"))]
    assert cands[0]["cadastral_ref"] == "9396306TN8199N"
    assert cands[0]["foral_ref"] is None
    # Las referencias forales no se tratan como RC del Catastro común.
    forales = [c for c in cands if c["foral_ref"]]
    assert forales and all(c["cadastral_ref"] is None for c in forales)
