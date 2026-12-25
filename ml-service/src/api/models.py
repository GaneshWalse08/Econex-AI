from fastapi import APIRouter, Depends

from src.core.config import Settings, get_settings
from src.core.schemas import ModelStatusResponse
from src.core.security import require_internal_key
from src.inference.registry import REGISTRY_FILE, load_registry

router = APIRouter(prefix="/ml/models", tags=["models"], dependencies=[Depends(require_internal_key)])


@router.get("/status", response_model=ModelStatusResponse)
def model_status(settings: Settings = Depends(get_settings)) -> ModelStatusResponse:
    models = load_registry(settings.artifacts_dir)
    note = (
        "No trained models registered yet. Models are registered by training pipelines after evaluation."
        if not models
        else "Production: the model beat the simple method in its test and is used. Experimental: it did not, so it is shown for research only. Research: a study whose result is reported, not a model that answers."
    )
    return ModelStatusResponse(models=models, count=len(models), registry_path=f"artifacts/{REGISTRY_FILE}", note=note)
