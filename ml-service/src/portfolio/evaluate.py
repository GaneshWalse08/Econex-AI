"""Module 9 past-data test: would the optimizer have done better than an equal split?

  python -m src.portfolio.evaluate run [--no-db]

On the first trading day of every month from January 2018, each method builds a portfolio from every stock that has 12 months
of prices up to the day before, using only those prices. The portfolio is held for the month (weights drift with prices) and
rebuilt; COST is paid on everything traded. Limits: MAX_STOCK per stock, MAX_SECTOR per sector, as a user would set them.

Compared: equal split (the benchmark), lowest risk, balanced risk, return-chasing (max Sharpe on the past 12 months' average
returns, to show what happens when past returns are trusted) and the NIFTY 50 index.
The ESG-tilted method is NOT tested: ECONEX has ESG scores for FY26 only, and using them for 2018 would look into the future.

Differences from the equal split are judged with a block bootstrap of months (blocks of BLOCK months, because good and bad
months cluster). Return per unit of risk is the main comparison, Holm-corrected over the three methods. The rules were fixed
before the test was run.

Known bias: today's list of companies is used for the past (survivorship). Companies that fell out of the index are missing, which
flatters every row alike, so only DIFFERENCES between rows mean something. Taxes are ignored.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys

import numpy as np
import pandas as pd

from src.ml.common import mlflow_log, now, register, save_evaluations
from src.portfolio import optimizer as O

log = logging.getLogger("portfolio.evaluate")
START = "2018-01-01"
COST = 0.002          # 0.2 % of what is bought or sold (brokerage, taxes on trades, spread)
MAX_STOCK, MAX_SECTOR = 0.10, 0.30
TESTED = ("equal", "min_risk", "balanced_risk", "max_sharpe")
BLOCK, DRAWS = 3, 5000
PERIODS = [("2018-01-01", "2020-12-31"), ("2021-01-01", "2023-12-31"), ("2024-01-01", "2026-12-31")]
KEYS = ("perYear", "volatility", "returnPerRisk", "worstFall")


def month_starts(days: pd.DatetimeIndex, start: str) -> list[pd.Timestamp]:
    first = pd.Series(days, index=days).groupby(days.to_period("M")).first()
    return [d for d in first if d >= pd.Timestamp(start)]


def backtest(closes: pd.DataFrame, sectors: pd.Series, start: str = START, methods: tuple[str, ...] = TESTED) -> tuple[dict, dict, list]:
    """Daily returns after costs, and the share of the portfolio traded at each monthly rebuild, per method.
    A portfolio chosen with prices up to the day before month start a is bought at that day's close."""
    held_r = O.daily_returns(closes).fillna(0.0)  # a missing day for a held stock counts as no move
    starts = month_starts(closes.index, start)
    rets, traded = {m: [] for m in methods}, {m: [] for m in methods}
    held = {m: pd.Series(dtype=float) for m in methods}
    sizes = []
    for k, a in enumerate(starts):
        b = starts[k + 1] if k + 1 < len(starts) else closes.index[-1] + pd.Timedelta(days=1)
        known = closes.loc[closes.index < a]
        win, _ = O.risk_window(known)
        win = win.loc[:, known.iloc[-1].notna()[win.columns].to_numpy()]  # only stocks that still trade
        cov = O.covariance(win)
        sec = sectors.reindex(cov.index)
        ms, mx, _ = O.fit_limits(sec, MAX_STOCK, MAX_SECTOR)
        days = held_r.loc[(held_r.index >= a) & (held_r.index < b)]
        sizes.append(int(cov.shape[0]))
        for m in methods:
            w, _ = O.weights(m, cov, sec, ms, mx, mu=win.mean() * O.YEAR)
            w = w[w > 0]
            t = float(w.sub(held[m], fill_value=0.0).abs().sum()) if len(held[m]) else 1.0
            growth = (1 + days[w.index]).cumprod()
            value = growth @ w
            daily = value / value.shift(1, fill_value=1.0) - 1
            daily.iloc[0] = (1 + daily.iloc[0]) * (1 - COST * t) - 1
            rets[m].append(daily)
            traded[m].append(t)
            held[m] = growth.iloc[-1] * w / value.iloc[-1]
        log.info("%s: %d stocks", a.date(), cov.shape[0])
    return {m: pd.concat(v) for m, v in rets.items()}, traded, sizes


def summary(x: np.ndarray) -> dict:
    """Facts about daily returns: per year, ups and downs, return per unit of risk, worst fall."""
    path = np.cumprod(1 + x)
    vol = float(x.std(ddof=1) * np.sqrt(O.YEAR))
    per_year = float(path[-1] ** (O.YEAR / len(x)) - 1)
    return {"perYear": per_year, "volatility": vol, "returnPerRisk": per_year / vol, "worstFall": float((path / np.maximum.accumulate(path) - 1).min())}


def compare(d: pd.Series, base: pd.Series, seed: int = 0) -> dict:
    """Method minus equal split, with 95 % ranges and two-sided p from a bootstrap of month blocks."""
    months = d.index.to_period("M")
    pos = [np.flatnonzero(months == m) for m in months.unique()]
    rng = np.random.default_rng(seed)
    nb = int(np.ceil(len(pos) / BLOCK))
    a, b = d.to_numpy(), base.reindex(d.index).to_numpy()
    draws = {k: [] for k in KEYS}
    for _ in range(DRAWS):
        idx = np.concatenate([np.concatenate(pos[s:s + BLOCK]) for s in rng.integers(0, len(pos) - BLOCK + 1, nb)])
        sa, sb = summary(a[idx]), summary(b[idx])
        for k in KEYS:
            draws[k].append(sa[k] - sb[k])
    ra, rb = summary(a), summary(b)
    out = {}
    for k in KEYS:
        v = np.array(draws[k])
        out[k] = {"diff": ra[k] - rb[k], "ci95": [float(x) for x in np.percentile(v, [2.5, 97.5])],
                  "p": float(min(1.0, 2 * min((v <= 0).mean(), (v >= 0).mean())))}
    return out


def run(write: bool = True) -> dict:
    from src.core.db import get_db
    from src.news.impact import holm
    from src.portfolio import data
    db = get_db()
    info = data.stock_info(db)
    closes = data.closes(db, info.index.tolist() + [data.MARKET], "2016-01-01")
    market = closes.pop(data.MARKET)
    rets, traded, sizes = backtest(closes, info["sector"])
    idx = rets["equal"].index
    rets["nifty50"] = O.daily_returns(market.to_frame()).iloc[:, 0].reindex(idx).fillna(0.0)
    results = {}
    for m, d in rets.items():
        r = {"all": summary(d.to_numpy()), "periods": []}
        for a, b in PERIODS:
            part = d[(d.index >= a) & (d.index <= b)]
            if len(part) > 60:
                r["periods"].append({"from": str(part.index[0].date()), "to": str(part.index[-1].date()), **summary(part.to_numpy())})
        if m in traded:
            r["tradedPerYear"] = float(np.mean(traded[m][1:]) * 12)
        if m != "equal":
            r["vsEqual"] = compare(d, rets["equal"])
        results[m] = r
    tested = [m for m in TESTED if m != "equal"]
    for m, p in zip(tested, holm([results[m]["vsEqual"]["returnPerRisk"]["p"] for m in tested])):
        results[m]["vsEqual"]["returnPerRisk"]["pHolm"] = p
    info_doc = {"from": str(idx[0].date()), "to": str(idx[-1].date()), "months": len(traded["equal"]), "stocksPerMonth": [min(sizes), max(sizes)],
                "cost": COST, "maxStock": MAX_STOCK, "maxSector": MAX_SECTOR, "block": BLOCK, "draws": DRAWS}
    log.info("results %s", json.dumps({m: r["all"] | {"vsEqual": {k: round(v["diff"], 4) for k, v in r.get("vsEqual", {}).items()}} for m, r in results.items()}, indent=1))
    if write:
        flat = {f"{m}_{k}": v for m, r in results.items() for k, v in r["all"].items()}
        rid = mlflow_log("econex-m9-portfolio", O.VERSION, {"version": O.VERSION, **{k: v for k, v in info_doc.items() if k != "stocksPerMonth"}}, flat, tags={"module": "M9"})
        notes = ["Today's list of companies is used for the past (survivorship bias): every row looks better than it really was, so only the differences mean something.",
                 "The ESG-tilted portfolio is not tested: ESG scores exist for FY26 only.", "Taxes are not included; trading costs are, at 0.2 % of what is traded."]
        save_evaluations(db, [{"module": "M9", "task": "portfolio", "target": "backtest", "model": m, "modelLabel": O.LABELS.get(m, "NIFTY 50 index"),
                               "version": O.VERSION, "isBaseline": m in ("equal", "nifty50"), "selected": False, "results": r, "data": info_doc, "notes": notes,
                               "mlflowRunId": rid, "trainedAt": now()} for m, r in results.items()])
        register("portfolio_optimizer", O.VERSION, "portfolio", {f"{m}_returnPerRisk": r["all"]["returnPerRisk"] for m, r in results.items()}, rid, stage="research")
    return {"data": info_doc, "results": results}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Module 9 past-data test")
    ap.add_argument("what", choices=["run"])
    ap.add_argument("--no-db", action="store_true")
    a = ap.parse_args()
    log.info("done: %s", json.dumps(run(not a.no_db), default=str)[:3000])


if __name__ == "__main__":
    main()
