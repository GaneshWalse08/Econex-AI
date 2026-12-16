"""Module 8 endpoint: ranks the stored stock features for one investor profile. Nothing about the user is stored here."""
from datetime import datetime, timezone
from typing import Literal

import numpy as np
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.core import db as dbm
from src.core.security import require_internal_key

router = APIRouter(prefix="/ml", tags=["recommendations"], dependencies=[Depends(require_internal_key)])


class Profile(BaseModel):
    goal: Literal["growth", "income", "preserve", "balanced"]
    risk: Literal["cautious", "balanced", "adventurous"]
    esgImportance: Literal["low", "medium", "high"]
    esgFocus: Literal["balanced", "environment", "social", "governance"] = "balanced"
    minEsg: Literal["none", "average", "strong"] = "none"
    preferredSectors: list[str] = Field(default_factory=list, max_length=30)
    avoidedSectors: list[str] = Field(default_factory=list, max_length=30)
    amount: float | None = Field(default=None, gt=0)


class RecommendRequest(BaseModel):
    profile: Profile
    limit: int = Field(default=10, ge=1, le=30)


def _clean(o):
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_clean(v) for v in o]
    if isinstance(o, np.generic):
        o = o.item()
    return None if isinstance(o, float) and not np.isfinite(o) else o


@router.post("/recommend")
def recommend(req: RecommendRequest) -> dict:
    from src.reco import engine, features
    df = features.load(dbm.get_db())
    if df.empty:
        raise HTTPException(status_code=503, detail="Stock features are not built yet: run python -m src.reco.features")
    at, price = df["computedAt"].max(), df["priceDate"].dropna().max()
    return _clean(engine.recommend(df, req.profile.model_dump(), req.limit)) | {
        "featuresAt": at.to_pydatetime().astimezone(timezone.utc).isoformat() if at.tzinfo else at.isoformat(),
        "pricesAsOf": price.date().isoformat(), "generatedAt": datetime.now(timezone.utc).isoformat()}
