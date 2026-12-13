"""Run tracking: MLflow when it is installed (experiment "econex-data-ingestion"), and always a
JSON run record in data/external/metadata/runs/ so a run is traceable without MLflow."""
from __future__ import annotations

import json
from pathlib import Path

from src.core.config import SERVICE_ROOT

RUNS = SERVICE_ROOT / "data" / "external" / "metadata" / "runs"
EXPERIMENT = "econex-data-ingestion"


def _flat(prefix: str, obj, out: dict) -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            _flat(f"{prefix}.{k}" if prefix else str(k), v, out)
    elif isinstance(obj, (int, float)) and not isinstance(obj, bool):
        out[prefix] = float(obj)


def log_run(run: dict, artifacts: list[Path]) -> str:
    RUNS.mkdir(parents=True, exist_ok=True)
    path = RUNS / f"{run['runAt'].replace(':', '').replace('-', '')}.json"
    path.write_text(json.dumps(run, indent=2, default=str, ensure_ascii=False), encoding="utf-8")
    try:
        import mlflow
    except ImportError:
        return f"MLflow not installed; run recorded in {path.relative_to(SERVICE_ROOT)}"
    # MLflow 3 retired the plain-folder store: runs go to a local SQLite file, artifacts to mlruns/.
    db = (SERVICE_ROOT / "mlflow.db").resolve().as_posix()
    mlflow.set_tracking_uri(f"sqlite:///{db}")
    if mlflow.get_experiment_by_name(EXPERIMENT) is None:
        mlflow.create_experiment(EXPERIMENT, artifact_location=(SERVICE_ROOT / "mlruns").resolve().as_uri())
    mlflow.set_experiment(EXPERIMENT)
    metrics: dict[str, float] = {}
    _flat("", {k: run[k] for k in ("esg", "crosscheck", "flags", "financial") if k in run}, metrics)
    with mlflow.start_run(run_name=f"ingest-{run['runAt']}"):
        mlflow.log_params({"sources": ",".join(run["downloads"]), "registryVersion": run.get("registryVersion")})
        mlflow.log_metrics({k.replace(" ", "_")[:250]: v for k, v in metrics.items()})
        for a in artifacts:
            if a.exists():
                mlflow.log_artifact(str(a))
    return f"MLflow run logged to experiment '{EXPERIMENT}' (ml-service/mlruns) and {path.relative_to(SERVICE_ROOT)}"
