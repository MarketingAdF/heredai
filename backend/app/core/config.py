"""Configuración central (variables de entorno, ver .env.example en la raíz)."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    app_name: str = "Heredai"
    environment: str = "development"

    database_url: str = "postgresql+psycopg://inmo:inmo@localhost:5432/inmo"
    # Conexiones por proceso. Con Supabase (pooler de sesión) hay un límite total de
    # clientes por plan: backend, worker y beat suman cada uno su propio pool.
    db_pool_size: int = 10
    db_max_overflow: int = 20
    redis_url: str = "redis://localhost:6379/0"

    # Seguridad
    secret_key: str = "change-me-in-production"
    access_token_minutes: int = 60 * 12
    # Clave Fernet (urlsafe base64, 32 bytes) para cifrar campos sensibles (NIF, etc.)
    field_encryption_key: str = ""
    admin_email: str = "admin@example.com"
    admin_password: str = ""
    cors_origins: str = "http://localhost:3000"

    # Almacenamiento (local | s3)
    storage_backend: str = "local"
    storage_local_path: str = "./storage"
    s3_endpoint_url: str = ""
    s3_bucket: str = "heredai"
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_region: str = "eu-south-2"
    # Supabase Storage (S3 compatible) exige direcciones «path-style»: S3_FORCE_PATH_STYLE=true.
    # Cabecera de cifrado del lado servidor solo si el proveedor la admite (p. ej. «AES256»
    # en AWS); Supabase y MinIO sin KMS la rechazan y ya cifran en reposo.
    s3_force_path_style: bool = False
    s3_server_side_encryption: str = ""
    max_upload_mb: int = 25

    # Fuentes externas
    http_user_agent: str = "HEREDAI/0.1 (+contacto en la configuracion del despliegue)"
    http_timeout_s: float = 40.0
    catastro_min_interval_s: float = 1.0  # pausa mínima entre peticiones al Catastro
    ign_min_interval_s: float = 0.5
    cartociudad_min_interval_s: float = 0.3

    # Inteligencia artificial (opcional; desactivada si no hay clave)
    anthropic_api_key: str = ""
    ai_vision_model: str = "claude-opus-5-5"
    ai_text_model: str = "claude-opus-5-5"
    usd_to_eur: float = 0.92  # conversión para el registro de costes estimados

    # Búsqueda web contextual (opcional; desactivada si no hay clave)
    brave_search_api_key: str = ""

    # Planificador
    scheduler_timezone: str = "Europe/Madrid"
    # Primer arranque: importar límites municipales del IGN si la tabla está vacía
    auto_import_on_first_run: bool = True

    # Conservación de datos (RGPD): días tras los que se purgan registros técnicos
    retention_source_queries_days: int = 365
    retention_discarded_persons_days: int = 90

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
