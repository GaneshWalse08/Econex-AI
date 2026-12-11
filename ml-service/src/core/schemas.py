"""Shared response contracts. Every prediction endpoint (Phase 2+) returns PredictionEnvelope."""
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ModelInfo(BaseModel):
    name: str
    version: str
    task: str
    stage: str = Field(description="staging | production | archived")
    trained_at: datetime | None = None
    metrics: dict[str, float] = Field(default_factory=dict)
    mlflow_run_id: str | None = None


class PredictionEnvelope(BaseModel):
    model: ModelInfo
    as_of: datetime
    input_meta: dict[str, Any] = Field(default_factory=dict)
    prediction: dict[str, Any]
    uncertainty: dict[str, Any] | None = None
    evaluation_ref: str | None = None
    warnings: list[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    time: datetime


class ModelStatusResponse(BaseModel):
    models: list[ModelInfo]
    count: int
    registry_path: str
    note: str
