"""Validated settings loaded from environment variables (or a local .env file)."""
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", populate_by_name=True)

    app_name: str = "econex-ml-service"
    version: str = "0.2.0"
    environment: str = Field(default="development", alias="NODE_ENV")
    # Shared secret the Node backend sends in X-Internal-Key. Required: no default on purpose.
    ml_service_api_key: str = Field(alias="ML_SERVICE_API_KEY", min_length=16)
    artifacts_dir: Path = Field(default=SERVICE_ROOT / "artifacts", alias="ML_ARTIFACTS_DIR")

    # Phase 2: the ML service reads/writes market data in the same MongoDB as the backend.
    mongodb_uri: str = Field(default="mongodb://127.0.0.1:27017/econex", alias="MONGODB_URI")
    universe_path: Path = Field(default=SERVICE_ROOT / "config" / "universe.json", alias="UNIVERSE_PATH")
    history_period: str = Field(default="10y", alias="MARKET_HISTORY_PERIOD")
    quote_workers: int = Field(default=8, alias="MARKET_QUOTE_WORKERS", ge=1, le=32)


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
