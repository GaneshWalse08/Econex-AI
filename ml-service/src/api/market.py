"""Market endpoints: ingestion triggers (internal, used by backend scheduled jobs) and
technical analysis for one stock."""
import logging
import threading
import time
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.core import db as dbm
from src.core.config import Settings, get_settings
from src.core.security import require_internal_key
from src.esg import pipeline as esg_pipeline
from src.fundamentals import pipeline as fundamentals_pipeline
from src.ingestion import market_pipeline as pipeline
from src.market import prices as price_repo
from src.market.technicals_service import build_technicals, visible_start
from src.market.universe import load_universe

log = logging.getLogger(__name__)
router = APIRouter(prefix="/ml", tags=["market"], dependencies=[Depends(require_internal_key)])

JobName = Literal["history", "history_full", "quotes", "eod", "profiles", "fundamentals", "esg_score", "news", "news_world", "model_check"]
_locks = {name: threading.Lock() for name in ("history", "history_full", "quotes", "eod", "profiles", "fundamentals", "esg_score", "news", "news_world", "model_check")}
_status: dict[str, dict] = {}


def _run(job: str, settings: Settings) -> dict:
    uni = load_universe(settings.universe_path)
    db = dbm.get_db()
    if job == "history":
        return pipeline.run_history(db, uni, full=False)
    if job == "history_full":
        return pipeline.run_history(db, uni, full=True)
    if job == "quotes":
        return pipeline.run_quotes(db, uni)[0]
    if job == "eod":
        return {**pipeline.run_eod(db, uni), "recommendationFeatures": _refresh_features(db), "newsSectorDays": _refresh_sector_days(db)}
    if job == "fundamentals":
        return fundamentals_pipeline.run_fundamentals(db, uni)
    if job == "esg_score":
        return esg_pipeline.run_score(db, uni)
    if job == "news":
        from src.news.pipeline import run_live  # loads the language model: only when needed
        return run_live(db)
    if job == "news_world":
        from src.news.pipeline import run_world
        return run_world(db)
    if job == "model_check":
        from src.mlops import check
        return check.summary(check.run(db))
    return pipeline.run_profiles(db, uni)


def _refresh_features(db) -> dict:
    """Module 8 reads prices through this table. A problem here must not fail the price update itself."""
    try:
        from src.portfolio import stored
        from src.reco import features
        return {**features.build(db), "readyPortfolios": stored.refresh(db)}
    except Exception as exc:
        log.exception("recommendation features not refreshed")
        return {"error": str(exc)[:300]}


def _refresh_sector_days(db) -> dict:
    """The new closing prices complete yesterday's and today's rows of the sector news table."""
    try:
        from src.news import sector_impact
        return sector_impact.build(db)
    except Exception as exc:
        log.exception("sector news table not refreshed")
        return {"error": str(exc)[:300]}


class JobResult(BaseModel):
    job: str
    status: Literal["completed", "failed"]
    startedAt: datetime
    durationSec: float
    result: dict | None = None
    error: str | None = None


@router.post("/ingest/market/{job}", response_model=JobResult)
def ingest(job: JobName, settings: Settings = Depends(get_settings)) -> JobResult:
    """Runs a pipeline job synchronously (seconds to a few minutes). The backend's BullMQ worker
    calls this with a long timeout. A per-job lock rejects concurrent runs of the same job."""
    lock = _locks[job]
    if not lock.acquire(blocking=False):
        raise HTTPException(status_code=409, detail=f"Job '{job}' is already running")
    started, t0 = datetime.now(timezone.utc), time.time()
    try:
        result = _run(job, settings)
        out = JobResult(job=job, status="completed", startedAt=started, durationSec=round(time.time() - t0, 2), result=_jsonable(result))
    except Exception as exc:  # report, don't crash the service
        log.exception("ingest job %s failed", job)
        out = JobResult(job=job, status="failed", startedAt=started, durationSec=round(time.time() - t0, 2), error=str(exc)[:500])
    finally:
        lock.release()
    _status[job] = out.model_dump()
    return out


@router.get("/ingest/market/status")
def ingest_status() -> dict:
    return {"jobs": _status, "running": [j for j, lk in _locks.items() if lk.locked()]}


def _jsonable(obj):
    if isinstance(obj, dict):
        return {k: _jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_jsonable(v) for v in obj]
    if isinstance(obj, datetime):
        return obj.isoformat()
    return obj


class TechnicalsRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=30, pattern=r"^[A-Za-z0-9&^._-]+$")
    range: Literal["1M", "3M", "6M", "1Y", "3Y", "5Y", "10Y", "MAX"] = "1Y"


def get_price_loader():
    db = dbm.get_db()
    return lambda symbol: price_repo.load_prices(db, symbol)


@router.post("/stocks/technicals")
def technicals(req: TechnicalsRequest, load=Depends(get_price_loader)) -> dict:
    prices = load(req.symbol.upper())
    if prices.empty:
        raise HTTPException(status_code=404, detail=f"No stored price history for {req.symbol}")
    if len(prices) < 30:
        raise HTTPException(status_code=422, detail=f"Not enough history for {req.symbol} ({len(prices)} bars)")
    payload = build_technicals(prices, visible_start(req.range, prices.index[-1]))
    return {"symbol": req.symbol.upper(), "range": req.range, "provider": "yahoo", "freshness": "EOD", **payload}
