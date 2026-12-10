"""Configuración de pytest.

Los tests de integración usan una base de datos PostgreSQL+PostGIS SEPARADA
(`TEST_DATABASE_URL`, por defecto `.../inmo_test`). Nunca tocan la base de datos
de trabajo. Las respuestas de fuentes externas usadas en los tests son capturas
REALES guardadas en tests/fixtures (ver MANIFEST.json), no datos inventados.
"""
import os
import tempfile
from pathlib import Path

FIXTURES = Path(__file__).parent / "fixtures"

_TEST_DB = os.environ.get("TEST_DATABASE_URL", "postgresql+psycopg://inmo:inmo@localhost:5432/inmo_test")
os.environ["DATABASE_URL"] = _TEST_DB
os.environ["STORAGE_BACKEND"] = "local"
os.environ["STORAGE_LOCAL_PATH"] = tempfile.mkdtemp(prefix="inmo-test-storage-")
os.environ["ADMIN_EMAIL"] = "admin@test.local"
os.environ["ADMIN_PASSWORD"] = "test-password-123"
os.environ["SECRET_KEY"] = "test-secret-key-only-for-automated-tests-0123456789"
# Sin claves externas en los tests: ningún test genera coste ni llama a servicios de pago.
os.environ["ANTHROPIC_API_KEY"] = ""
os.environ["BRAVE_SEARCH_API_KEY"] = ""
os.environ.setdefault("FIELD_ENCRYPTION_KEY", "")
# Los tests no deben encolar tareas reales en Redis (la cola es compartida con el worker).
os.environ["AUTO_IMPORT_ON_FIRST_RUN"] = "false"
os.environ["REDIS_URL"] = "redis://127.0.0.1:1/0"

import pytest  # noqa: E402


def load_fixture(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


@pytest.fixture(scope="session")
def db_ready():
    """Crea el esquema en la base de datos de pruebas (alembic upgrade head)."""
    from sqlalchemy import create_engine, text

    from alembic import command
    from alembic.config import Config

    try:
        eng = create_engine(_TEST_DB)
        with eng.connect() as c:
            c.execute(text("select postgis_version()"))
    except Exception as e:  # pragma: no cover
        pytest.skip(f"Base de datos de pruebas no disponible ({_TEST_DB}): {e}")
    cfg = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    cfg.set_main_option("script_location", str(Path(__file__).parents[1] / "alembic"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield eng
    eng.dispose()


@pytest.fixture(scope="session")
def client(db_ready):
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        r = c.post("/api/auth/login", data={"username": "admin@test.local", "password": "test-password-123"})
        assert r.status_code == 200, r.text
        c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
        yield c
