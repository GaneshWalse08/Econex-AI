"""Module 5 online endpoint: analyse user-supplied text (optionally against a company's BRSR data).

Batch results for every company are precomputed (python -m src.ml.greenwashing.analyzer run) and
read by the backend from MongoDB; this endpoint only serves the "check a claim" box.
"""
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from src.core import db as dbm
from src.core.security import require_internal_key

router = APIRouter(prefix="/ml/greenwashing", tags=["greenwashing"], dependencies=[Depends(require_internal_key)])


class CheckRequest(BaseModel):
    text: str = Field(min_length=10, max_length=3000)
    symbol: str | None = Field(default=None, max_length=20)

    @field_validator("symbol")
    @classmethod
    def _symbol(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        v = v.strip().upper()
        if not re.fullmatch(r"[A-Z0-9&\-]{1,20}", v):
            raise ValueError("invalid symbol")
        return v


@router.post("/check")
def check(req: CheckRequest) -> dict:
    from src.ml.greenwashing import analyzer
    try:
        return analyzer.check_text(dbm.get_db(), req.text, req.symbol)
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Greenwashing models are not trained yet")
