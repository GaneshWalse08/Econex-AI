"""Model registry reader.

Trained models are registered in artifacts/registry.json by the training pipelines
(Phase 5 onward), *after* they pass evaluation gates. This reader never invents entries:
if nothing has been trained yet, it returns an empty list.

The public website has no artifacts folder of its own: there the list is the copy that
`python -m src.online.publish data` put in the online database (sitestatus, _id "registry").
"""
import json
from pathlib import Path

from src.core.schemas import ModelInfo

REGISTRY_FILE = "registry.json"


def load_registry(artifacts_dir: Path) -> list[ModelInfo]:
    path = artifacts_dir / REGISTRY_FILE
    if path.exists():
        raw = json.loads(path.read_text(encoding="utf-8"))
    else:
        from src.ml.common import small_models
        if not small_models():
            return []
        from src.core.db import get_db
        raw = get_db()["sitestatus"].find_one({"_id": "registry"}) or {}
    return [ModelInfo.model_validate(item) for item in raw.get("models", [])]
