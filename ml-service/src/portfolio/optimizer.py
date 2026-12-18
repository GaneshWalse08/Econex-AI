"""Module 9: turns a list of stocks into a portfolio. Pure functions: the website, the past-data test and the tests use the same code.

Inputs: daily adjusted closes, each stock's sector and ESG score, an amount in rupees and the user's limits.

Risk ("current market conditions") is read from the last WINDOW trading days only: how much each share moved and how the
shares moved together. The covariance is shrunk towards a simple target (Ledoit-Wolf), the standard fix for noisy estimates.
Past average RETURNS are deliberately not used to build the four portfolios: they are too noisy to forecast with, and an
optimizer fed with them piles into last year's winners. (The return-chasing method, max_sharpe, exists only for the past-data
test, to show this.)

  equal          the same amount in every stock (the benchmark every method must beat)
  min_risk       the mix with the smallest expected ups and downs
  balanced_risk  each stock adds about the same amount of risk (risk parity), so no single share dominates
  esg_tilt       the lowest-risk mix whose ESG score is at least ESG_TILT points above the equal split's

All are long-only (no borrowing, no short selling), fully invested, within the per-stock and per-sector limits.
Weights then become whole shares at the latest close (allocate); what cannot buy a whole share stays as cash.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

VERSION = "m9-v1.0"
METHODS = ("equal", "min_risk", "balanced_risk", "esg_tilt")
LABELS = {"equal": "Equal split", "min_risk": "Lowest risk", "balanced_risk": "Balanced risk", "esg_tilt": "ESG-tilted", "max_sharpe": "Return-chasing (test only)"}
WINDOW = 252          # trading days of prices that describe the current market (about 12 months)
MIN_DAYS = 200        # a stock needs this many of them
BREAK = 0.35          # a one-day move this big is an unadjusted split or demerger in our data, not a real move
ESG_TILT = 5.0        # ESG points above the equal split that esg_tilt aims for
KEEP_MIN = 0.02       # a stock the user asked to keep gets at least 2 %
YEAR = 252


# ---------------------------------------------------------------- data
def daily_returns(closes: pd.DataFrame) -> pd.DataFrame:
    """Daily returns from closes (date index, one column per stock). Price breaks count as no move; a missing day stays missing."""
    r = closes.pct_change(fill_method=None)
    return r.mask(r.abs() >= BREAK, 0.0)


def risk_window(closes: pd.DataFrame, window: int = WINDOW) -> tuple[pd.DataFrame, list[str]]:
    """The last `window` days of returns for the stocks with enough of them, and the stocks left out."""
    r = daily_returns(closes).iloc[-window:]
    have = r.notna().sum()
    ok = have[have >= MIN_DAYS].index.tolist()
    return r[ok], sorted(set(closes.columns) - set(ok))


def covariance(r: pd.DataFrame) -> pd.DataFrame:
    """Yearly covariance, Ledoit-Wolf shrinkage. A missing day counts as no move (rare: holidays of single stocks)."""
    from sklearn.covariance import LedoitWolf
    x = r.fillna(0.0).to_numpy()
    s = LedoitWolf().fit(x - x.mean(0)).covariance_ * YEAR
    return pd.DataFrame(s, index=r.columns, columns=r.columns)


# ---------------------------------------------------------------- limits
def fit_limits(sectors: pd.Series, max_stock: float, max_sector: float, keep: list[str] | None = None) -> tuple[float, float, list[str]]:
    """The tightest limits that still let all the money be invested. Raises them (with a note) when the user's are impossible."""
    notes, n = [], len(sectors)
    keep = [k for k in (keep or []) if k in sectors.index]
    if n * max_stock < 1 - 1e-9:
        new = float(np.ceil(100 / n) / 100)
        notes.append(f"With {n} stocks the limit per stock was raised from {max_stock:.0%} to {new:.0%}, so all the money can be invested.")
        max_stock = new
    if len(keep) * KEEP_MIN > 1:
        raise ValueError(f"Too many stocks to keep: at most {int(1 / KEEP_MIN)}")
    counts = sectors.value_counts()
    while sum(min(max_sector, c * max_stock) for c in counts) < 1 - 1e-9:
        max_sector = round(max_sector + 0.05, 2)
    if n * max_stock <= 1 + 1e-9:
        notes.append(f"With {n} stocks and at most {max_stock:.0%} in each, the only possible mix is an equal split, so every method gives the same answer. Add stocks or raise the limit to see a difference.")
    for s, c in counts.items():  # stocks the user keeps need room in their sector
        need = KEEP_MIN * sum(sectors[k] == s for k in keep)
        if need > max_sector:
            max_sector = need
    return max_stock, max_sector, notes


def _solve(objective, n: int, sectors: pd.Series, max_stock: float, max_sector: float, keep_mask: np.ndarray,
           x0: np.ndarray, upper: np.ndarray | None = None, extra: list | None = None, jac=None) -> np.ndarray:
    from scipy.optimize import minimize
    hi = np.minimum(max_stock, upper if upper is not None else np.ones(n))
    bounds = [(KEEP_MIN if k else 0.0, h) for k, h in zip(keep_mask, hi)]
    cons = [{"type": "eq", "fun": lambda w: w.sum() - 1, "jac": lambda w: np.ones_like(w)}]
    for s in sectors.unique():
        m = (sectors == s).to_numpy().astype(float)
        cons.append({"type": "ineq", "fun": lambda w, m=m: max_sector - m @ w, "jac": lambda w, m=m: -m})
    cons += extra or []
    x0 = np.clip(x0, [b[0] for b in bounds], [b[1] for b in bounds])
    res = minimize(objective, x0 / x0.sum(), jac=jac, bounds=bounds, constraints=cons, method="SLSQP", options={"maxiter": 500, "ftol": 1e-12})
    w = np.clip(res.x, 0, None)
    w[w < 1e-5] = 0.0
    return w / w.sum()


def weights(method: str, cov: pd.DataFrame, sectors: pd.Series, max_stock: float, max_sector: float, keep: list[str] | None = None,
            esg: pd.Series | None = None, mu: pd.Series | None = None) -> tuple[pd.Series, dict]:
    """Target weights for one method. Returns (weights, facts about the solution)."""
    names = cov.index
    S, n = cov.to_numpy(), len(names)
    sectors = sectors.reindex(names)
    keep_mask = names.isin(keep or [])
    vol = np.sqrt(np.diag(S))
    info: dict = {}
    if method == "equal":
        return _equal_within_limits(names, sectors, max_stock, max_sector), info
    if method == "min_risk":
        w = _solve(lambda w: w @ S @ w, n, sectors, max_stock, max_sector, keep_mask, 1 / vol, jac=lambda w: 2 * S @ w)
    elif method == "balanced_risk":
        def spread(w):  # how unequal the risk shares are; 0 = every stock adds the same risk
            sw = S @ w
            rc = w * sw
            v = rc.sum()
            a = rc / v - 1 / n
            grad = 2 * (a * sw / v + S @ (a * w) / v - 2 * sw * (a @ rc) / v ** 2)
            return float((a ** 2).sum()) * 1e3, grad * 1e3
        w = _solve(spread, n, sectors, max_stock, max_sector, keep_mask, 1 / vol, jac=True)
    elif method == "esg_tilt":
        e = esg.reindex(names)
        has = e.notna().to_numpy()
        if has.sum() < 2:
            raise ValueError("ESG-tilted needs at least 2 stocks with an ESG score")
        ev = e.fillna(0).to_numpy()
        target = float(e[has].mean()) + ESG_TILT
        best = _max_esg(ev, has, sectors, max_stock, max_sector, keep_mask)
        info = {"esgTarget": round(min(target, best - 0.01), 2), "esgTargetWanted": round(target, 2), "esgBestPossible": round(best, 2)}
        cons = [{"type": "ineq", "fun": lambda w: ev @ w - info["esgTarget"], "jac": lambda w: ev}]
        w = _solve(lambda w: w @ S @ w, n, sectors, max_stock, max_sector, keep_mask, np.where(has, 1 / vol, 0) + 1e-9,
                   upper=np.where(has, 1.0, 0.0), extra=cons, jac=lambda w: 2 * S @ w)
    elif method == "max_sharpe":
        m = mu.reindex(names).to_numpy()
        w = _solve(lambda w: -(m @ w) / np.sqrt(w @ S @ w), n, sectors, max_stock, max_sector, keep_mask, np.ones(n))
    else:
        raise ValueError(f"unknown method {method}")
    return pd.Series(w, index=names), info


def _equal_within_limits(names: pd.Index, sectors: pd.Series, max_stock: float, max_sector: float) -> pd.Series:
    """Equal split; a sector above its limit is scaled down and the rest shared equally among the others."""
    w = pd.Series(1 / len(names), index=names)
    for _ in range(50):
        per = w.groupby(sectors).sum()
        over = per[per > max_sector + 1e-9]
        if over.empty:
            break
        capped = sectors.isin(over.index)
        w[capped] *= sectors[capped].map(max_sector / per[over.index])
        w[~capped] += (1 - w.sum()) / (~capped).sum()
    return w.clip(upper=max_stock) / w.clip(upper=max_stock).sum()


def _max_esg(ev, has, sectors, max_stock, max_sector, keep_mask) -> float:
    """The highest ESG score any allowed mix can reach (a small linear programme)."""
    from scipy.optimize import linprog
    n = len(ev)
    bounds = [(KEEP_MIN if k else 0.0, max_stock if h else 0.0) for k, h in zip(keep_mask, has)]
    a_ub = [(sectors == s).to_numpy().astype(float) for s in sectors.unique()]
    res = linprog(-ev, A_ub=np.array(a_ub), b_ub=np.full(len(a_ub), max_sector), A_eq=np.ones((1, n)), b_eq=[1], bounds=bounds, method="highs")
    if not res.success:
        raise ValueError("No mix of the stocks with an ESG score fits within the limits")
    return float(-res.fun)


# ---------------------------------------------------------------- whole shares
LIMIT_SLACK = 0.01  # whole shares may take a stock or sector this much past its limit


def use_up(shares: pd.Series, cash: float, p: pd.Series, goal: pd.Series, stock_cap: pd.Series, sec: pd.Series, sector_cap: pd.Series,
           slack: float) -> tuple[pd.Series, float]:
    """Invest the cash that is left: buy one more share, or give up one share of a stock for shares of another, whichever
    leaves the least cash. Repeats until nothing lowers it. A stock may move away from its goal by one of its own shares, or by
    `slack` if that is more; caps may be passed by `slack`."""
    names, n, price = list(shares.index), shares.to_dict(), p.to_dict()
    in_sector = {s: [x for x in names if sec[x] == sec[s]] for s in names}

    def allowed(new: dict, s: str) -> bool:
        value = new[s] * price[s]
        return (abs(value - goal[s]) <= max(price[s], slack) + 1e-6 and value <= stock_cap[s] + slack
                and sum(new[x] * price[x] for x in in_sector[s]) <= sector_cap[sec[s]] + slack)

    for _ in range(100):
        best, best_cash = None, cash - 0.01
        for give in [None, *(s for s in names if n[s] > 1)]:
            free = cash + (price[give] if give else 0.0)
            for take in names:
                k = int(free // price[take])
                left = free - k * price[take]
                if take == give or k < 1 or left >= best_cash:
                    continue
                new = {**n, take: n[take] + k} | ({give: n[give] - 1} if give else {})
                if allowed(new, take) and (give is None or allowed(new, give)):
                    best, best_cash = new, left
        if best is None:
            break
        n, cash = best, best_cash
    return pd.Series(n).reindex(shares.index).astype(int), float(cash)


def allocate(target: pd.Series, price: pd.Series, amount: float, max_stock: float | None = None,
             sectors: pd.Series | None = None, max_sector: float | None = None, stretch: bool = False) -> dict:
    """Whole shares closest to the target weights. First every stock gets the shares that fit its target; then the cash
    left buys one more share at a time of the stock furthest below its target (or least above it) that the cash can still
    pay for, until no share is affordable. Only stocks with a target are bought. At last `use_up` trades single shares to
    invest the small rest. The limits hold (unless the target itself was already above them), except that this last step may
    pass them by at most LIMIT_SLACK of the money: whole shares rarely fit a limit exactly, and idle cash helps nobody.
    `stretch` (ready-made portfolios): when more than 2 % is still idle, which happens with small amounts, the limits are doubled."""
    target = target[target > 0]
    p = price.reindex(target.index)
    shares = np.floor(target * amount / p).astype(int)
    cash = amount - float((shares * p).sum())
    stock_cap = np.maximum(target, max_stock if max_stock is not None else 1.0) * amount + 1e-6
    sec = sectors.reindex(target.index).fillna("?") if sectors is not None else pd.Series("?", index=target.index)
    sector_cap = (np.maximum(target.groupby(sec).sum(), max_sector if max_sector is not None else 1.0) * amount + 1e-6)
    while True:
        value = shares * p
        sector_value = value.groupby(sec).sum()
        fits = (p <= cash) & (value + p <= stock_cap) & (sector_value.reindex(sec).to_numpy() + p <= sector_cap.reindex(sec).to_numpy())
        can = (target * amount - value)[fits]
        if can.empty:
            break
        s = can.idxmax()
        shares[s] += 1
        cash -= float(p[s])
    shares, cash = use_up(shares, cash, p, target * amount, stock_cap, sec, sector_cap, LIMIT_SLACK * amount)
    if stretch and cash > 0.02 * amount:
        while True:
            value = shares * p
            can = ((value + p) / target)[(p <= cash) & (value + p <= 2 * stock_cap)]
            if can.empty:
                break
            s = can.idxmin()
            shares[s] += 1
            cash -= float(p[s])
    value = shares * p
    invested = float(value.sum())
    rows = [{"symbol": s, "shares": int(shares[s]), "price": float(p[s]), "value": float(value[s]), "weight": float(value[s] / amount),
             "target": float(target[s])} for s in target.index if shares[s] > 0]
    return {"holdings": sorted(rows, key=lambda r: -r["value"]), "cash": round(cash, 2), "invested": round(invested, 2),
            "notBought": [s for s in target.index if shares[s] == 0]}


# ---------------------------------------------------------------- describing a mix
def describe(w: pd.Series, cov: pd.DataFrame, r: pd.DataFrame, sectors: pd.Series, esg: pd.Series) -> dict:
    """Facts about a mix, all from the past. None of them is a forecast of returns."""
    w = w[w > 0]
    S = cov.loc[w.index, w.index].to_numpy()
    var = float(w @ S @ w)
    rc = w * (S @ w.to_numpy()) / var
    path = (1 + (r[w.index].fillna(0.0) @ w)).cumprod()  # this mix, rebalanced daily, over the given past
    e = esg.reindex(w.index)
    by_sector = w.groupby(sectors.reindex(w.index)).sum().sort_values(ascending=False)
    return {"volatility": float(np.sqrt(var)), "worstFall": float((path / path.cummax() - 1).min()), "pastReturn": float(path.iloc[-1] - 1),
            "holdings": int(len(w)), "effectiveHoldings": float(1 / (w ** 2).sum()), "largest": float(w.max()),
            "sectors": [{"sector": s, "weight": float(v)} for s, v in by_sector.items()],
            "esgScore": float((w[e.notna()] * e.dropna()).sum() / w[e.notna()].sum()) if e.notna().any() else None,
            "esgCovered": float(w[e.notna()].sum()), "riskShare": {s: float(v) for s, v in rc.items()}}


def market_conditions(r: pd.DataFrame, market: pd.Series | None, vix: pd.Series | None) -> dict:
    """What 'current market conditions' means here: the window used, how bumpy the market is now, how much shares move together."""
    c = r.fillna(0.0).corr().to_numpy()
    out = {"from": r.index[0].date().isoformat(), "to": r.index[-1].date().isoformat(), "days": int(len(r)),
           "avgCorrelation": float(c[np.triu_indices_from(c, 1)].mean()) if len(c) > 1 else None}
    if market is not None and len(market.dropna()) > 3 * YEAR:
        m = daily_returns(market.to_frame()).iloc[:, 0].dropna()
        rolling = m.rolling(YEAR).std().dropna() * np.sqrt(YEAR)
        out |= {"marketVolatility": float(rolling.iloc[-1]), "marketVolatilityTypical": float(rolling.median()), "marketSince": m.index[0].date().isoformat()}
    if vix is not None and len(vix.dropna()):
        v = vix.dropna()
        out |= {"vix": float(v.iloc[-1]), "vixDate": v.index[-1].date().isoformat(), "vixTypical": float(v.iloc[-YEAR * 5:].median())}
    return out


def build(closes: pd.DataFrame, info: pd.DataFrame, amount: float, max_stock: float, max_sector: float, keep: list[str] | None = None,
          methods: tuple[str, ...] = METHODS, stretch: bool = False) -> dict:
    """All methods for one list of stocks. `info`: index symbol, columns sector, esgScore, lastClose."""
    r3 = daily_returns(closes).iloc[-3 * YEAR:]
    r, left_out = risk_window(closes)
    if r.shape[1] < 2:
        raise ValueError("At least 2 stocks with 12 months of prices are needed")
    cov = covariance(r)
    sectors, esg = info["sector"].reindex(cov.index), info["esgScore"].reindex(cov.index)
    max_stock, max_sector, notes = fit_limits(sectors, max_stock, max_sector, keep)
    out = {}
    for m in methods:
        try:
            w, extra = weights(m, cov, sectors, max_stock, max_sector, keep, esg)
        except ValueError as e:
            out[m] = {"method": m, "label": LABELS[m], "error": str(e)}
            continue
        out[m] = {"method": m, "label": LABELS[m], "weights": {s: float(v) for s, v in w[w > 0].items()}, **extra,
                  "facts": describe(w, cov, r3.reindex(columns=cov.index), sectors, esg), **allocate(w, info["lastClose"], amount, max_stock, sectors, max_sector, stretch)}
    return {"methods": out, "leftOut": left_out, "limits": {"maxStock": max_stock, "maxSector": max_sector, "keep": keep or [], "notes": notes},
            "stocks": cov.index.tolist(), "version": VERSION}
