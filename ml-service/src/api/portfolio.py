"""Module 9 endpoints: build a portfolio, suggest one, and follow a saved one. Nothing about the user is stored here."""
from datetime import datetime, timezone
from typing import Literal

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.api.recommend import Profile, _clean
from src.core import db as dbm
from src.core.security import require_internal_key

router = APIRouter(prefix="/ml/portfolio", tags=["portfolio"], dependencies=[Depends(require_internal_key)])
HISTORY_YEARS = 4  # the risk window needs 1 year, the facts about a mix look back 3


class Limits(BaseModel):
    amount: float = Field(gt=0, le=1e10)
    maxStock: float = Field(default=0.2, gt=0, le=1)
    maxSector: float = Field(default=0.4, gt=0, le=1)


class OptimizeRequest(Limits):
    symbols: list[str] = Field(min_length=2, max_length=40)
    keep: list[str] = Field(default_factory=list, max_length=40)


class SuggestRequest(BaseModel):
    kind: str = Field(pattern=r"^[a-z_]{2,20}$")  # for_you, sector, overall, or a draft of src/portfolio/drafts.py
    amount: float = Field(gt=0, le=1e10)
    profile: Profile | None = None
    sectors: list[str] = Field(default_factory=list, max_length=10)


class Holding(BaseModel):
    symbol: str = Field(max_length=30)
    shares: int = Field(ge=0, le=10_000_000)


class ImproveRequest(BaseModel):
    holdings: list[Holding] = Field(min_length=1, max_length=40)
    cash: float = Field(default=0, ge=0, le=1e10)
    extra: float = Field(default=0, ge=0, le=1e10)
    goal: Literal["balanced_risk", "min_risk", "esg_tilt", "equal", "max_sharpe"] = "balanced_risk"
    maxStock: float = Field(default=0.2, gt=0, le=1)
    maxSector: float = Field(default=0.4, gt=0, le=1)
    keep: list[str] = Field(default_factory=list, max_length=40)
    add: list[str] = Field(default_factory=list, max_length=10)
    drop: list[str] = Field(default_factory=list, max_length=40)
    profile: Profile | None = None


class TrackRequest(BaseModel):
    holdings: list[Holding] = Field(min_length=1, max_length=40)
    cash: float = Field(default=0, ge=0)
    since: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


def _info():
    from src.portfolio import data
    info = data.stock_info(dbm.get_db())
    if info.empty:
        raise HTTPException(status_code=503, detail="Stock features are not built yet: run python -m src.reco.features")
    return info


def _since() -> pd.Timestamp:
    return pd.Timestamp.now(tz="UTC").tz_localize(None).normalize() - pd.DateOffset(years=HISTORY_YEARS)


_returns_of: dict = {}  # {price date: 3-year returns}: reading every price takes seconds and changes once a day


def _returns(info: pd.DataFrame) -> pd.Series:
    from src.portfolio import data, drafts
    day = info["priceDate"].dropna().max()
    if day not in _returns_of:
        _returns_of.clear()
        _returns_of[day] = drafts.past_returns(data.closes(dbm.get_db(), list(info.index), _since()))
    return _returns_of[day]


def _build(symbols: list[str], amount: float, max_stock: float, max_sector: float, keep: list[str], methods: tuple[str, ...] | None = None,
           refit: bool = False) -> dict:
    from src.portfolio import data, optimizer as O
    db, info = dbm.get_db(), _info()
    unknown = sorted(set(symbols) - set(info.index[info["lastClose"].notna()]))
    if unknown:
        raise HTTPException(status_code=400, detail=f"No price for: {', '.join(unknown)}")
    closes = data.closes(db, symbols, _since())
    market = data.closes(db, [data.MARKET, data.VIX], "2016-01-01")
    dear: list[str] = []
    try:
        out = O.build(closes, info, amount, max_stock, max_sector, keep, methods or O.METHODS, refit)
        # A suggestion is refitted without companies whose one share costs more than their part, so all the money is spread.
        # One at a time, the dearest first: without it the others get more money and may fit.
        while refit and (skip := out["methods"][methods[0]].get("notBought")) and len(closes.columns) > 2:
            dear.append(max(skip, key=lambda s: info.at[s, "lastClose"]))
            closes = closes.drop(columns=dear[-1])
            out = O.build(closes, info, amount, max_stock, max_sector, keep, methods, refit)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    r, _ = O.risk_window(closes[out["stocks"]])
    price_date = info.loc[out["stocks"], "priceDate"].dropna().max()
    return out | {"tooDear": [{"symbol": s, "price": float(info.at[s, "lastClose"])} for s in dear], "market": O.market_conditions(r, market.get(data.MARKET), market.get(data.VIX)),
                  "sectors": {s: info.at[s, "sector"] for s in out["stocks"]}, "esg": {s: info.at[s, "esgScore"] for s in out["stocks"]},
                  "pricesAsOf": price_date.date().isoformat() if pd.notna(price_date) else None, "generatedAt": datetime.now(timezone.utc).isoformat()}


@router.post("/optimize")
def optimize(req: OptimizeRequest) -> dict:
    symbols = list(dict.fromkeys(req.symbols))
    return _clean(_build(symbols, req.amount, req.maxStock, req.maxSector, [k for k in req.keep if k in symbols]))


@router.post("/suggest")
def suggest(req: SuggestRequest) -> dict:
    from src.portfolio import data, drafts, suggest as S
    try:
        if req.kind in drafts.THEMES:
            info = _info()
            ret = _returns(info) if req.kind == "past_winners" else None
            c = drafts.candidates(info, req.kind, ret)
        else:
            c = S.candidates(_info(), req.kind, req.profile.model_dump() if req.profile else None, req.sectors)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    max_stock, max_sector = c.pop("limits")
    built = _build([s["symbol"] for s in c["picks"]], req.amount, max_stock, max_sector, [], tuple(dict.fromkeys([c["method"], "equal"])), refit=True)
    return _clean(c | built)


@router.get("/drafts")
def all_drafts() -> dict:
    """Every ready-made draft: its companies, how the money is split, and past facts. No amount is needed yet."""
    from src.portfolio import data, drafts, optimizer as O
    info = _info()
    closes = data.closes(dbm.get_db(), [*info.index, data.MARKET], _since())
    market = closes.pop(data.MARKET) if data.MARKET in closes else None
    price_date = info["priceDate"].dropna().max()
    vol = float(O.daily_returns(market.to_frame()).iloc[-O.YEAR:, 0].std() * O.YEAR ** 0.5) if market is not None else None
    return _clean({"drafts": drafts.build_all(info, closes), "marketVolatility": vol,
                   "pricesAsOf": price_date.date().isoformat() if pd.notna(price_date) else None, "generatedAt": datetime.now(timezone.utc).isoformat()})


@router.post("/improve")
def improve(req: ImproveRequest) -> dict:
    """Improve a saved portfolio: today's mix, the goal's mix for the same shares (plus swaps), the trades between them,
    and past facts, outcome ranges and the efficient frontier. Nothing is forecast and nothing is traded."""
    from src.portfolio import data, improve as I
    db, info = dbm.get_db(), _info()
    shares = pd.Series({h.symbol: h.shares for h in req.holdings}).groupby(level=0).sum()
    symbols = list(dict.fromkeys([*shares.index, *req.add]))
    unknown = sorted(set(symbols) - set(info.index[info["lastClose"].notna()]))
    if unknown:
        raise HTTPException(status_code=400, detail=f"No price for: {', '.join(unknown)}")
    long = data.closes(db, symbols, "2016-01-01")
    today = pd.Timestamp.now(tz="UTC").tz_localize(None).normalize()
    recent = long.loc[today - pd.DateOffset(years=HISTORY_YEARS):]
    market = data.closes(db, [data.MARKET, data.VIX], "2016-01-01")
    try:
        out = I.improve(shares, req.cash, recent, long, info, req.goal, req.maxStock, req.maxSector, req.keep, req.add, req.drop,
                        req.extra, req.profile.model_dump() if req.profile else None)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    from src.portfolio import optimizer as O
    if data.MARKET in market:  # the NIFTY 50 over exactly the same past periods, as a yardstick
        start = out["outcomes"]["after"]["from"]
        out["outcomes"]["nifty"] = I.outcomes(pd.Series({data.MARKET: 1.0}), market[[data.MARKET]].loc[start:], out["total"])
    r, _ = O.risk_window(recent[out["stocks"]])
    names = sorted({*symbols, *(a["symbol"] for w in out["weak"] for a in w["alternatives"])})
    price_date = info.loc[out["stocks"], "priceDate"].dropna().max()
    return _clean(out | {"market": O.market_conditions(r, market.get(data.MARKET), market.get(data.VIX)),
                         "sectors": {s: info.at[s, "sector"] for s in names if s in info.index},
                         "esg": {s: info.at[s, "esgScore"] for s in names if s in info.index},
                         "pricesAsOf": price_date.date().isoformat() if pd.notna(price_date) else None,
                         "generatedAt": datetime.now(timezone.utc).isoformat()})


@router.post("/track")
def track(req: TrackRequest) -> dict:
    """Value of saved holdings on every trading day since `since`, next to the NIFTY 50 scaled to the same start value.
    Adjusted closes are used throughout, so dividends count as if reinvested."""
    from src.portfolio import data
    shares = pd.Series({h.symbol: h.shares for h in req.holdings}).groupby(level=0).sum()
    px = data.closes(dbm.get_db(), [*shares.index, data.MARKET], pd.Timestamp(req.since) - pd.Timedelta(days=10))
    if px.empty or data.MARKET not in px:
        raise HTTPException(status_code=503, detail="No prices stored yet")
    market = px.pop(data.MARKET)
    missing = sorted(set(shares.index) - set(px.columns))
    px = px.reindex(columns=[s for s in shares.index if s in px.columns]).ffill()
    start = px.index[px.index <= pd.Timestamp(req.since)]
    px = px.loc[start[-1]:] if len(start) else px  # value on the day saved (or the trading day before)
    value = px.mul(shares[px.columns]).sum(axis=1, min_count=1) + req.cash
    market = market.reindex(px.index).ffill()
    nifty = market / market.iloc[0] * value.iloc[0]
    series = [{"date": d.date().isoformat(), "value": round(float(v), 2), "nifty": round(float(n), 2)} for d, v, n in zip(value.index, value, nifty)]
    return _clean({"series": series, "start": series[0], "latest": series[-1], "change": float(value.iloc[-1] / value.iloc[0] - 1),
                   "niftyChange": float(market.iloc[-1] / market.iloc[0] - 1), "missing": missing,
                   "latestPrices": {s: float(px[s].dropna().iloc[-1]) for s in px.columns if px[s].notna().any()}})
