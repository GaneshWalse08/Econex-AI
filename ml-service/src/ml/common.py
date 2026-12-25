"""Shared plumbing for trained models: MLflow runs, the artifacts registry, stored evaluations."""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path

from src.core.config import SERVICE_ROOT, get_settings

log = logging.getLogger("ml")
EVALUATIONS = "modelevaluations"


def now() -> datetime:
    return datetime.now(timezone.utc)


def artifacts_dir() -> Path:
    try:
        d = Path(get_settings().artifacts_dir)
    except Exception:  # settings need the internal key; training scripts can run without it
        d = SERVICE_ROOT / "artifacts"
    d.mkdir(parents=True, exist_ok=True)
    return d


def small_models() -> bool:
    """True on the public website: the small tested models answer, not the large language models (src/online/store.py).
    Also true for the website's scheduled jobs while FinBERT is not in the online database (it does not fit the free one)."""
    try:
        role = get_settings().role
    except Exception:  # no settings: training scripts
        return False
    if role == "jobs":
        from src.online.store import has_large
        return not has_large()
    return role == "web"


def online_models() -> None:
    """Fetches the small models from the online database, once per start."""
    from src.core.db import get_db
    from src.online.store import pull
    pull(get_db(), "web", artifacts_dir())


def mlflow_log(experiment: str, run_name: str, params: dict, metrics: dict[str, float],
               artifacts: list[Path] | None = None, tags: dict | None = None) -> str | None:
    """Logs one run; returns its id, or None when MLflow is not installed (training still succeeds)."""
    os.environ.setdefault("MLFLOW_DISABLE_AGENT_HINT", "1")
    try:
        import mlflow
    except ImportError:
        log.warning("MLflow not installed: run %s not tracked", run_name)
        return None
    mlflow.set_tracking_uri(f"sqlite:///{(SERVICE_ROOT / 'mlflow.db').resolve().as_posix()}")
    if mlflow.get_experiment_by_name(experiment) is None:
        mlflow.create_experiment(experiment, artifact_location=(SERVICE_ROOT / "mlruns").resolve().as_uri())
    mlflow.set_experiment(experiment)
    with mlflow.start_run(run_name=run_name) as run:
        mlflow.log_params({k: (json.dumps(v) if isinstance(v, (dict, list)) else v) for k, v in params.items()})
        clean = {k: float(v) for k, v in metrics.items() if v is not None and v == v}
        if clean:
            mlflow.log_metrics(clean)
        if tags:
            mlflow.set_tags(tags)
        for a in artifacts or []:
            if Path(a).exists():
                mlflow.log_artifact(str(a))
        return run.info.run_id


def register(name: str, version: str, task: str, metrics: dict[str, float], run_id: str | None, stage: str = "production", passed: bool = True) -> None:
    """Upserts artifacts/registry.json (read by GET /ml/models/status). The quality gate: a model that did not beat the simple
    method in its test (`passed=False`) is never registered as production."""
    if stage == "production" and not passed:
        log.warning("%s did not beat the simple method: registered as experimental", name)
        stage = "experimental"
    path = artifacts_dir() / "registry.json"
    data = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"models": []}
    data["models"] = [m for m in data["models"] if m["name"] != name]
    data["models"].append({"name": name, "version": version, "task": task, "stage": stage,
                           "trained_at": now().isoformat(), "mlflow_run_id": run_id,
                           "metrics": {k: round(float(v), 4) for k, v in metrics.items() if v is not None and v == v}})
    data["models"].sort(key=lambda m: m["name"])
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def save_evaluations(db, docs: list[dict], key: tuple[str, ...] = ("module", "task", "target", "model")) -> int:
    """Replaces the stored evaluation of each (module, task, target, model)."""
    from pymongo import ReplaceOne
    if not docs:
        return 0
    db[EVALUATIONS].create_index([(k, 1) for k in key], unique=True)
    ops = [ReplaceOne({k: d.get(k) for k in key}, d, upsert=True) for d in docs]
    db[EVALUATIONS].bulk_write(ops)
    return len(ops)
