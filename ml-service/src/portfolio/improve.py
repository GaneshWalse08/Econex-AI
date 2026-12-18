"""Module 9: improve a saved portfolio. Pure functions, used by the /ml/portfolio/improve endpoint and the tests.

Starting point: the shares the user holds, valued at the latest close, plus their cash (and any money they want to add).
The chosen goal (one of the optimizer's methods) gives a target mix for the same shares, plus any the user swaps in and
minus any they swap out. The difference becomes a list of whole shares to sell and to buy.

Everything shown is from the past and is labelled so:
  facts       ups and downs, worst fall, ESG score, before and after (optimizer.describe)
  outcomes    what the amount became over every past 1, 3 and 5-year period: the worst, the typical (median) and the best
  frontier    the least risky mix for each level of PAST return, with the portfolio before and after marked on it
  weak        holdings flagged by fixed rules: much more of the risk than of the money, above the stock limit, or ranked
              low by the Module 8 ranking (which scores quality, ESG, value, dividends and calm prices, not past return)
Nothing here forecasts a return. Past returns appear only in the frontier and in the outcome ranges, never in a target mix,
except for the "past return per risk" goal, which is offered with a warning because the 2018-2026 test did not support it.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from src.portfolio import optimizer as O

GOALS = ("balanced_risk", "min_risk", "esg_tilt", "equal", "max_sharpe")
GOAL_LABELS = {"balanced_risk": "Balanced risk", "min_risk": "Lowest risk", "esg_tilt": "ESG-tilted", "equal": "Equal split",
               "max_sharpe": "Highest past return per risk"}
HORIZONS = (1, 3, 5)          # years, for the outcome ranges
STEP = 21                     # a new past period starts about every month
FRONTIER_POINTS = 14
COST = 0.002                  # the trading cost assumed in the past-data test, used for the estimate shown
RISK_HEAVY = 1.5              # a holding is "risk-heavy" when its share of the risk is at least 1.5 times its share of the money ...
RISK_HEAVY_MIN = 0.10         # ... and at least 10 % of the total risk
LOW_RANK = 2 / 3              # "ranks low": in the bottom third of the shares the ranking allows
ALTERNATIVES = 2
LIMIT_WORDS = {"noPriceHistory": "it has too little price history", "avoidedSector": "it is in a business type the profile avoids",
               "tooBumpy": "its price is among the bumpiest for this risk level", "lossMaking": "it made a loss recently",
               "noEsgScore": "it has no ESG score", "esgTooLow": "its ESG score is below the profile's minimum",
               "tooExpensive": "one share costs more than the amount"}


def past_mean(closes: pd.DataFrame, years: int = 3) -> pd.Series:
    """Average yearly return over the last `years` years (simple daily average x 252). Past only: not a forecast."""
    return O.daily_returns(closes).iloc[-years * O.YEAR:].mean() * O.YEAR


def current_mix(shares: pd.Series, price: pd.Series) -> tuple[pd.Series, pd.Series]:
    """Value now of each holding and its share of the invested money (cash left out)."""
    value = (shares * price.reindex(shares.index)).astype(float)
    return value, value / value.sum()


def trades(before: pd.Series, after: pd.Series, price: pd.Series) -> list[dict]:
    """One row per stock: shares now, shares after, the change and its value. Sells first, then buys, then unchanged."""
    names = list(dict.fromkeys([*before.index, *after.index]))
    rows = []
    for s in names:
        b, a = int(before.get(s, 0)), int(after.get(s, 0))
        d = a - b
        rows.append({"symbol": s, "before": b, "after": a, "change": d, "price": float(price[s]), "value": float(d * price[s]),
                     "action": "sell" if d < 0 else "buy" if d > 0 else "keep"})
    order = {"sell": 0, "buy": 1, "keep": 2}
    return sorted(rows, key=lambda r: (order[r["action"]], -abs(r["value"])))


def outcomes(w: pd.Series, closes: pd.DataFrame, amount: float, horizons=HORIZONS) -> dict:
    """What `amount` in this mix became over every past period of 1, 3 and 5 years. The mix is set back to its weights
    every day. Only days on which every holding had a price are used, so the history starts when the youngest share listed."""
    w = w[w > 0]
    px = closes.reindex(columns=w.index)
    first = px.apply(lambda c: c.first_valid_index()).max()
    r = O.daily_returns(px.loc[first:]).iloc[1:].fillna(0.0)
    path = pd.concat([pd.Series([1.0], index=[first]), (1 + r @ w).cumprod()])
    out = {"from": first.date().isoformat(), "to": path.index[-1].date().isoformat(), "amount": amount, "periods": {}}
    for y in horizons:
        h = y * O.YEAR
        if len(path) <= h:
            out["periods"][str(y)] = {"years": y, "count": 0}
            continue
        starts = range(0, len(path) - h, STEP)
        g = pd.Series([path.iloc[i + h] / path.iloc[i] for i in starts], index=[path.index[i] for i in starts])
        worst, best = g.idxmin(), g.idxmax()
        out["periods"][str(y)] = {"years": y, "count": int(len(g)), "worst": float(g.min() * amount), "typical": float(g.median() * amount),
                                  "best": float(g.max() * amount), "shareBelowStart": float((g < 1).mean()),
                                  "worstFrom": worst.date().isoformat(), "bestFrom": best.date().isoformat()}
    return out


def frontier(cov: pd.DataFrame, mu: pd.Series, sectors: pd.Series, max_stock: float, max_sector: float,
             points: int = FRONTIER_POINTS) -> list[dict]:
    """The least risky mix for each level of past return, within the limits. Past returns only: shows the trade-off the
    past offered, not one the future will."""
    from scipy.optimize import linprog
    names = cov.index
    S, m, n = cov.to_numpy(), mu.reindex(names).to_numpy(), len(names)
    keep = np.zeros(n, dtype=bool)
    lo_w, _ = O.weights("min_risk", cov, sectors, max_stock, max_sector)
    lo = float(m @ lo_w.to_numpy())
    a_ub = np.array([(sectors.reindex(names) == s).to_numpy().astype(float) for s in sectors.reindex(names).unique()])
    res = linprog(-m, A_ub=a_ub, b_ub=np.full(len(a_ub), max_sector), A_eq=np.ones((1, n)), b_eq=[1], bounds=[(0, max_stock)] * n, method="highs")
    hi = float(-res.fun) if res.success else lo
    out = [{"risk": float(np.sqrt(lo_w.to_numpy() @ S @ lo_w.to_numpy())), "ret": lo}]
    for t in np.linspace(lo, hi, points)[1:]:
        cons = [{"type": "ineq", "fun": lambda w, t=t: m @ w - t, "jac": lambda w: m}]
        w = O._solve(lambda w: w @ S @ w, n, sectors.reindex(names), max_stock, max_sector, keep, lo_w.to_numpy() + 1e-9,
                     extra=cons, jac=lambda w: 2 * S @ w)
        if m @ w >= t - 1e-4:
            out.append({"risk": float(np.sqrt(w @ S @ w)), "ret": float(m @ w)})
    return out


def point(w: pd.Series, cov: pd.DataFrame, mu: pd.Series) -> dict:
    w = w[w > 0]
    S = cov.loc[w.index, w.index].to_numpy()
    return {"risk": float(np.sqrt(w.to_numpy() @ S @ w.to_numpy())), "ret": float(mu.reindex(w.index).to_numpy() @ w.to_numpy())}


def weak(w: pd.Series, facts: dict, max_stock: float, info: pd.DataFrame, profile: dict, held: list[str]) -> list[dict]:
    """Holdings flagged by fixed rules, each with its reasons and up to 2 better-ranked shares of the same business type."""
    from src.reco import engine
    df = info.reset_index()
    ranked = engine.score_all(df, profile)["hybrid"]
    pos = {s: i for i, s in enumerate(ranked["symbol"])}
    limits = engine.broken_limits(df.reset_index(drop=True), profile)
    limits.index = df["symbol"]
    priced = set(info.index[info["lastClose"].notna()])
    out = []
    for s in w.index:
        reasons = []
        risk = facts["riskShare"].get(s, 0.0)
        if risk >= RISK_HEAVY * w[s] and risk >= RISK_HEAVY_MIN:
            reasons.append({"rule": "riskHeavy", "text": f"It carries {risk:.0%} of the portfolio's risk with {w[s]:.0%} of the money."})
        if w[s] > max_stock + 1e-6:
            reasons.append({"rule": "tooBig", "text": f"It holds {w[s]:.0%} of the money, more than the {max_stock:.0%} limit."})
        if s in pos:
            if pos[s] >= LOW_RANK * len(ranked):
                reasons.append({"rule": "lowRank", "text": f"It ranks {pos[s] + 1} of {len(ranked)} shares in the Module 8 ranking for this profile."})
        elif s in limits.index:
            why = [LIMIT_WORDS[k] for k, v in limits.loc[s].items() if v]
            if why:
                reasons.append({"rule": "outsideLimits", "text": f"The ranking leaves it out: {'; '.join(why)}."})
        if not reasons:
            continue
        sector = info.at[s, "sector"] if s in info.index else None
        better = ranked.index < pos[s] if s in pos else np.ones(len(ranked), dtype=bool)  # only shares ranked above it
        alt = ranked[better & (ranked["sector"] == sector) & ~ranked["symbol"].isin(held) & ranked["symbol"].isin(priced)].head(ALTERNATIVES)
        out.append({"symbol": s, "sector": sector, "weight": float(w[s]), "riskShare": float(risk), "rank": pos[s] + 1 if s in pos else None,
                    "reasons": reasons, "alternatives": [{"symbol": a.symbol, "rank": int(i) + 1} for i, a in alt.iterrows()]})
    return out, len(ranked)


def improve(shares: pd.Series, cash: float, closes: pd.DataFrame, long_closes: pd.DataFrame, info: pd.DataFrame, goal: str,
            max_stock: float, max_sector: float, keep: list[str] | None = None, add: list[str] | None = None,
            drop: list[str] | None = None, extra: float = 0.0, profile: dict | None = None) -> dict:
    """Everything for one saved portfolio and one goal. `closes`: the last few years, `long_closes`: all history (for outcomes)."""
    from src.portfolio.suggest import NEUTRAL
    if goal not in GOALS:
        raise ValueError(f"unknown goal {goal}")
    shares = shares[shares > 0].groupby(level=0).sum()
    price = info["lastClose"]
    drop, add = [d for d in (drop or []) if d in shares.index], [a for a in (add or []) if a not in shares.index]
    value_now, w_now = current_mix(shares, price)
    total = float(value_now.sum()) + cash + extra
    universe = [s for s in shares.index if s not in drop] + add
    r, left_out = O.risk_window(closes.reindex(columns=universe))
    stuck = [s for s in left_out if s in shares.index]  # too little history to optimise: left as they are
    names = [s for s in universe if s not in left_out]
    if len(names) < 2:
        raise ValueError("At least 2 shares with 12 months of prices are needed")
    cov = O.covariance(r[names])
    sectors, esg = info["sector"].reindex(cov.index), info["esgScore"].reindex(cov.index)
    max_stock, max_sector, notes = O.fit_limits(sectors, max_stock, max_sector, [k for k in (keep or []) if k in names])
    mu = past_mean(closes.reindex(columns=names))
    target, extra_info = O.weights(goal, cov, sectors, max_stock, max_sector, keep, esg, mu)
    stuck_value = float(value_now.reindex(stuck).sum())
    plan = O.allocate(target, price, total - stuck_value, max_stock, sectors, max_sector)
    after = pd.Series({h["symbol"]: h["shares"] for h in plan["holdings"]} | {s: int(shares[s]) for s in stuck}, dtype=float)
    t = trades(shares, after, price)
    sold = -sum(x["value"] for x in t if x["value"] < 0)
    bought = sum(x["value"] for x in t if x["value"] > 0)

    # Before and after are described on one yardstick: every share held today or after the change (shares swapped out
    # are still part of "today"). Without swaps this is exactly the set the mix was built from.
    both = list(dict.fromkeys([*names, *(s for s in shares.index if s not in stuck)]))
    cov_b = cov if both == names else O.covariance(O.risk_window(closes.reindex(columns=both))[0][both])
    sec_b, esg_b = info["sector"].reindex(cov_b.index), info["esgScore"].reindex(cov_b.index)
    mu_b = past_mean(closes.reindex(columns=both))
    r3 = O.daily_returns(closes).iloc[-3 * O.YEAR:].reindex(columns=cov_b.index)
    w_before = w_now.reindex(cov_b.index).fillna(0.0)
    w_before = w_before / w_before.sum() if w_before.sum() > 0 else w_before
    after_value = (after.reindex(cov_b.index).fillna(0) * price.reindex(cov_b.index)).astype(float)
    w_after = after_value / after_value.sum()
    facts_before = O.describe(w_before, cov_b, r3, sec_b, esg_b) if w_before.sum() > 0 else None
    facts_after = O.describe(w_after, cov_b, r3, sec_b, esg_b)
    held_names = [s for s in shares.index if s in cov_b.index]
    flags, ranked_n = weak(w_now.reindex(held_names) / w_now.reindex(held_names).sum(), facts_before or {"riskShare": {}},
                           max_stock, info, profile or NEUTRAL, [*shares.index, *add]) if held_names else ([], 0)

    points = {"before": point(w_before, cov_b, mu_b) if w_before.sum() > 0 else None, "after": point(w_after, cov_b, mu_b)}
    for m in ("equal", "min_risk", "balanced_risk", "esg_tilt", "max_sharpe"):
        if m != goal:
            try:
                points[m] = point(O.weights(m, cov, sectors, max_stock, max_sector, keep, esg, mu)[0], cov_b, mu_b)
            except ValueError:
                pass
    return {
        "goal": goal, "goalLabel": GOAL_LABELS[goal], **extra_info,
        "total": total, "valueNow": float(value_now.sum()), "cash": cash, "extra": extra,
        "before": {"holdings": [{"symbol": s, "shares": int(shares[s]), "price": float(price[s]), "value": float(value_now[s]),
                                 "weight": float(value_now[s] / total)} for s in value_now.sort_values(ascending=False).index],
                   "facts": facts_before},
        "after": {"holdings": [{"symbol": s, "shares": int(after[s]), "price": float(price[s]), "value": float(after[s] * price[s]),
                                "weight": float(after[s] * price[s] / total)} for s in after.index if after[s] > 0],
                  "cash": plan["cash"], "notBought": plan["notBought"], "facts": facts_after},
        "trades": t, "sold": sold, "bought": bought, "turnover": float(max(sold, bought) / total) if total else 0.0,
        "costEstimate": float((sold + bought) * COST), "costRate": COST,
        "weak": flags, "rankedOf": ranked_n,
        "outcomes": {"before": outcomes(w_before, long_closes, total) if w_before.sum() > 0 else None,
                     "after": outcomes(w_after, long_closes, total)},
        "frontier": {"curve": frontier(cov, mu, sectors, max_stock, max_sector), "points": points, "years": 3},
        "limits": {"maxStock": max_stock, "maxSector": max_sector, "keep": keep or [], "notes": notes},
        "stuck": stuck, "dropped": drop, "added": add, "stocks": names, "version": O.VERSION,
    }
