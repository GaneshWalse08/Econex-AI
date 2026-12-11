"""Validated settings loaded from environment variables (or a local .env file)."""
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "econex-ml-service"
    version: str = "0.1.0"
    environment: str = Field(default="development", alias="NODE_ENV")
    # Shared secret the Node backend sends in X-Internal-Key. Required: no default on purpose.
    ml_service_api_key: str = Field(alias="ML_SERVICE_API_KEY", min_length=16)
    artifacts_dir: Path = Field(default=SERVICE_ROOT / "artifacts", alias="ML_ARTIFACTS_DIR")


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
