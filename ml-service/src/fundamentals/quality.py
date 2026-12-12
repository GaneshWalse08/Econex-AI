"""Financial Quality score (blueprint 10 §2), cross-sectional and sector-relative.

  Profitability = mean(z_ROE, z_ROCE, z_OPM)
  Stability     = mean(−z_D/E, z_CurrentRatio, z_InterestCover)
  Growth        = mean(z_RevenueCAGR3y, z_NetIncomeCAGR3y)      (EPS growth proxy: net income)
  Valuation     = mean(−z_PE, −z_PB)                              (positive earnings / equity only)
  FQ            = Φ(0.35·Prof + 0.30·Stab + 0.20·Growth + 0.15·Val) · 100

z-scores are computed within the sector when it has ≥ MIN_PEERS companies with that ratio, else
within the whole universe, after winsorising at the 5th/95th percentile. Missing components are
dropped and the remaining weights renormalised (never treated as zero), and the components used
are stored so the score is explainable.
"""
from __future__ import annotations

import math
from statistics import NormalDist

import numpy as np

MIN_PEERS = 5
WEIGHTS = {"profitability": 0.35, "stability": 0.30, "growth": 0.20, "valuation": 0.15}
COMPONENTS = {
    "profitability": [("roe", 1), ("roce", 1), ("operatingMargin", 1)],
    "stability": [("debtToEquity", -1), ("currentRatio", 1), ("interestCover", 1)],
    "growth": [("revenueCagr3y", 1), ("netIncomeCagr3y", 1)],
    "valuation": [("pe", -1), ("pb", -1)],
}


def _winsorized_z(values: dict[str, float]) -> dict[str, float]:
    arr = np.array(list(values.values()), dtype=float)
    lo, hi = np.percentile(arr, [5, 95])
    clipped = np.clip(arr, lo, hi)
    sd = clipped.std(ddof=0)
    if sd == 0:
        return {k: 0.0 for k in values}
    mu = clipped.mean()
    return {k: float((v - mu) / sd) for k, v in zip(values, clipped)}


def ratio_z_scores(rows: list[dict], key: str) -> tuple[dict[str, float], dict[str, str]]:
    """z-score of ratio `key` for every symbol that has it; also returns the peer group used."""
    have = {r["symbol"]: r["values"][key] for r in rows if r["values"].get(key) is not None}
    sectors = {r["symbol"]: r.get("sector") for r in rows}
    universe_z = _winsorized_z(have) if len(have) >= 2 else {}
    out, group = {}, {}
    by_sector: dict[str, dict[str, float]] = {}
    for sym, v in have.items():
        by_sector.setdefault(sectors[sym], {})[sym] = v
    for sector, vals in by_sector.items():
        if len(vals) >= MIN_PEERS:
            z = _winsorized_z(vals)
            for sym in vals:
                out[sym], group[sym] = z[sym], f"sector:{sector}"
        else:
            for sym in vals:
                if sym in universe_z:
                    out[sym], group[sym] = universe_z[sym], "universe"
    return out, group


def financial_quality(rows: list[dict]) -> dict[str, dict]:
    """rows: [{symbol, sector, values:{roe, roce, …, pe, pb}}] for ONE period (latest fiscal year).
    Returns {symbol: {score, components{…}, used[], peerGroups{}}}."""
    keys = {k for comp in COMPONENTS.values() for k, _ in comp}
    z = {}
    groups = {}
    for k in keys:
        z[k], groups[k] = ratio_z_scores(rows, k)
    # Peer medians per (ratio, peer group), so each input can be shown next to what it was compared with.
    medians: dict[tuple[str, str], tuple[float, int]] = {}
    for k in keys:
        pools: dict[str, list[float]] = {}
        for r in rows:
            v = r["values"].get(k)
            if v is None:
                continue
            pools.setdefault("universe", []).append(v)  # the universe z uses every company with the ratio
            if r.get("sector") is not None:
                pools.setdefault(f"sector:{r['sector']}", []).append(v)
        for g, vals in pools.items():
            medians[(k, g)] = (float(np.median(vals)), len(vals))
    sign_of = {k: sign for parts in COMPONENTS.values() for k, sign in parts}
    phi = NormalDist().cdf
    out = {}
    for r in rows:
        sym = r["symbol"]
        comps, used = {}, []
        for name, parts in COMPONENTS.items():
            vals = [sign * z[k][sym] for k, sign in parts if sym in z[k]]
            if vals:
                comps[name] = float(np.mean(vals))
                used.extend(k for k, _ in parts if sym in z[k])
        if not comps:
            out[sym] = {"score": None, "components": {}, "used": [], "peerGroups": {}}
            continue
        w = sum(WEIGHTS[c] for c in comps)
        combined = sum(WEIGHTS[c] * v for c, v in comps.items()) / w
        out[sym] = {
            "score": round(phi(combined) * 100, 1),
            "components": {c: round(v, 3) for c, v in comps.items()},
            "componentsMissing": [c for c in COMPONENTS if c not in comps],
            "used": sorted(used),
            "peerGroups": {k: groups[k][sym] for k in used},
            # Everything needed to explain the score: value, peer median, z (signed so higher = better).
            "inputs": {k: {"value": r["values"][k], "z": round(sign_of[k] * z[k][sym], 3),
                           "peerGroup": groups[k][sym], "peerMedian": medians[(k, groups[k][sym])][0],
                           "peerCount": medians[(k, groups[k][sym])][1], "higherIsBetter": sign_of[k] > 0}
                       for k in used},
            "weights": WEIGHTS,
            "combinedZ": round(combined, 3),
        }
    return out


def valuation_inputs(market_cap: float | None, net_income: float | None, equity: float | None) -> dict:
    """P/E and P/B from OUR statements and the market cap (only when earnings/equity are positive)."""
    pe = market_cap / net_income if market_cap and net_income and net_income > 0 else None
    pb = market_cap / equity if market_cap and equity and equity > 0 else None
    return {"pe": pe if pe is None or math.isfinite(pe) else None, "pb": pb if pb is None or math.isfinite(pb) else None}
