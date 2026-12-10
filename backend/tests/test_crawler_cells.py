"""Plan de rastreo progresivo (centro -> anillos -> sectores) sobre el límite REAL de Lugo (IGN)."""
import json

import pytest
from pyproj import Transformer
from shapely.geometry import Point, shape
from shapely.ops import transform, unary_union

from app.connectors.ign import parse_au_geojson
from app.services.crawler import compute_cells

from .conftest import load_fixture

LUGO_CENTER = Point(-7.5560, 43.0097)  # Plaza Mayor


@pytest.fixture(scope="module")
def lugo():
    m = parse_au_geojson(json.loads(load_fixture("ign_au_lugo.geojson")))[0]
    g = shape(m.geometry)
    if g.geom_type == "Polygon":
        from shapely.geometry import MultiPolygon

        g = MultiPolygon([g])
    return g


@pytest.fixture(scope="module")
def cells(lugo):
    return compute_cells(lugo, LUGO_CENTER, ring_width_m=1000, min_sectors=4)


def _utm(g):
    return transform(Transformer.from_crs(4326, 25829, always_xy=True).transform, g)


def test_cells_cover_the_whole_municipality(lugo, cells):
    total = _utm(lugo).area
    union = _utm(unary_union([c["geom"] for c in cells]))
    assert union.area == pytest.approx(total, rel=0.005)
    assert sum(c["area_m2"] for c in cells) == pytest.approx(total, rel=0.005)


def test_cells_do_not_overlap(cells):
    s = sum(_utm(c["geom"]).area for c in cells)
    u = _utm(unary_union([c["geom"] for c in cells])).area
    assert s == pytest.approx(u, rel=0.001)


def test_order_goes_from_center_to_periphery(cells):
    assert [c["order_index"] for c in cells] == list(range(len(cells)))
    rings = [c["ring"] for c in cells]
    assert rings == sorted(rings)
    assert rings[0] == 0
    first = cells[0]["geom"]
    assert first.buffer(1e-9).contains(LUGO_CENTER) or first.distance(LUGO_CENTER) < 1e-6


def test_outer_rings_have_more_sectors(cells):
    from collections import Counter

    n = Counter(c["ring"] for c in cells)
    assert n[0] <= 4
    assert max(n.values()) > 4


def test_cell_centers_inside_cells(cells):
    assert all(c["geom"].contains(c["center"]) for c in cells)
