from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
MODELS_DIR = STATIC_DIR / "models"
MATERIALS_DIR = STATIC_DIR / "materials"
UPLOADS_DIR = STATIC_DIR / "uploads"

for _d in (MODELS_DIR, MATERIALS_DIR, UPLOADS_DIR):
    _d.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "3D Room Studio API"
    debug: bool = True
    secret_key: str = "dev-only-insecure-secret-change-me"
    access_token_expire_minutes: int = 60 * 24 * 7
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    database_path: str = str(BASE_DIR / "room_studio.db")

    # Supabase Auth & optional server-side subscription sync
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""

    # External AI / 3D pipelines
    image_to_3d_provider: str = ""
    tripo_api_key: str = ""
    meshy_api_key: str = ""
    rodin_api_key: str = ""
    replicate_api_token: str = ""

    gemini_api_key: str = ""
    openai_api_key: str = ""
    depth_api_url: str = ""
    depth_api_key: str = ""
    sam_api_url: str = ""
    sam_api_key: str = ""
    video_recon_api_url: str = ""
    video_recon_api_key: str = ""

    # Stripe Billing (catalog lives purely in Stripe; resolved dynamically by lookup_key/metadata)
    stripe_enabled: bool = False
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    frontend_url: str = "http://localhost:3000"

    # Admin Dashboard access allowlist (comma-separated emails)
    admin_emails: str = ""

    @property
    def admin_email_list(self) -> set[str]:
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def supabase_public_key(self) -> str:
        return (self.supabase_publishable_key or self.supabase_anon_key).strip()

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url.strip() and self.supabase_public_key)


settings = Settings()
