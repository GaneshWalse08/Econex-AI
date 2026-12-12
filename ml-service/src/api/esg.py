"""ESG methodology endpoint: the scoring config is the single source of truth, so the backend
and UI show exactly the weights the scores were computed with."""
from fastapi import APIRouter, Depends

from src.core.security import require_internal_key
from src.esg.metrics import load_methodology
from src.fundamentals.pipeline import FQ_VERSION
from src.fundamentals.quality import COMPONENTS, MIN_PEERS, WEIGHTS

router = APIRouter(prefix="/ml/esg", tags=["esg"], dependencies=[Depends(require_internal_key)])


@router.get("/methodology")
def methodology() -> dict:
    return {"esg": load_methodology(),
            "financialQuality": {"version": FQ_VERSION, "weights": WEIGHTS, "minPeers": MIN_PEERS,
                                 "components": {k: [{"ratio": r, "sign": s} for r, s in v] for k, v in COMPONENTS.items()}}}
