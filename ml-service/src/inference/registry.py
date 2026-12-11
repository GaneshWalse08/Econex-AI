"""Model registry reader.

Trained models are registered in artifacts/registry.json by the training pipelines
(Phase 5 onward), *after* they pass evaluation gates. This reader never invents entries:
if nothing has been trained yet, it returns an empty list.
"""
import json
from pathlib import Path

from src.core.schemas import ModelInfo

REGISTRY_FILE = "registry.json"


def load_registry(artifacts_dir: Path) -> list[ModelInfo]:
    path = artifacts_dir / REGISTRY_FILE
    if not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [ModelInfo.model_validate(item) for item in raw.get("models", [])]
