from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from src.core.config import Settings, get_settings
from src.core.schemas import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/ml/health", response_model=HealthResponse)
def health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Liveness probe. Public (no secrets exposed) so container orchestrators can call it."""
    return HealthResponse(status="ok", service=settings.app_name, version=settings.version, time=datetime.now(timezone.utc))
