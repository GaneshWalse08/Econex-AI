"""Module 9: ready-made portfolio suggestions. Which stocks come from the Module 8 ranking; how much of each from the optimizer.

  for_you  the 12 best matches for the investor profile (at most 3 per sector), built with the method that suits the
           profile: lowest risk for a cautious investor, ESG-tilted when ESG matters a lot, otherwise balanced risk.
  sector   the best-ranked stocks of the sectors the user picks (up to 12, spread evenly over the sectors), balanced risk.
  overall  the 2 best-ranked stocks of every sector for an average investor (up to 20), balanced risk, at most 25 % per sector.
"An average investor" is the Module 8 balanced profile, whose limits leave out the bumpiest quarter of all shares.

"Best-ranked" is the hybrid score of Module 8: it describes how well a stock matches the wishes, not a forecast of its return.
"""
from __future__ import annotations

import math

import pandas as pd

from src.reco import engine

SIZE, OVERALL_SIZE = 12, 20
NEUTRAL = {"goal": "balanced", "risk": "balanced", "esgImportance": "medium", "esgFocus": "balanced", "minEsg": "none",
           "preferredSectors": [], "avoidedSectors": [], "amount": None}
LIMITS = {"for_you": (0.15, 0.35), "sector": (0.15, 1.0), "overall": (0.10, 0.25)}


def method_for(profile: dict) -> tuple[str, str]:
    if profile["risk"] == "cautious":
        return "min_risk", "You prefer calm investments, so this mix aims for the smallest ups and downs."
    if profile["esgImportance"] == "high":
        return "esg_tilt", "ESG matters a lot to you, so this mix raises the ESG score while keeping risk low."
    return "balanced_risk", "Each stock adds about the same amount of risk, so no single share dominates."


def candidates(info: pd.DataFrame, kind: str, profile: dict | None = None, sectors: list[str] | None = None) -> dict:
    """The stocks for one suggestion, with the method to build it and plain reasons."""
    df = info.reset_index()
    if kind == "for_you":
        if not profile:
            raise ValueError("a profile is needed")
        ranked = engine.pick(engine.score_all(df, profile)["hybrid"], SIZE, "hybrid")
        method, why = method_for(profile)
        reason = "The best matches for your Investor Profile, at most 3 companies from one business type."
    elif kind == "sector":
        sectors = [s for s in (sectors or []) if s in set(df["sector"])]
        if not sectors:
            raise ValueError("pick at least one sector")
        ranked = engine.score_all(df, {**NEUTRAL, "preferredSectors": sectors})["hybrid"]
        ranked = ranked[ranked["sector"].isin(sectors)]
        per = math.ceil(SIZE / len(sectors))
        ranked = ranked[ranked.groupby("sector").cumcount() < per].head(SIZE)
        method, why = "balanced_risk", "Each stock adds about the same amount of risk, so no single share dominates."
        reason = f"The best-ranked companies of {', '.join(sectors)} for an average investor. The jumpiest quarter of all shares is left out."
    elif kind == "overall":
        ranked = engine.score_all(df, NEUTRAL)["hybrid"]
        ranked = ranked[ranked.groupby("sector").cumcount() < 2].head(OVERALL_SIZE)
        method, why = "balanced_risk", "Each stock adds about the same amount of risk, so no single share dominates."
        reason = "The 2 best-ranked companies of every business type, for an average investor. The jumpiest quarter of all shares is left out."
    else:
        raise ValueError(f"unknown kind {kind}")
    if len(ranked) < 2:
        raise ValueError("fewer than 2 stocks match: choose more sectors or loosen the profile")
    return {"kind": kind, "method": method, "methodWhy": why, "reason": reason, "limits": LIMITS[kind],
            "picks": [{"symbol": r.symbol, "sector": r.sector, "matchScore": round(float(r.score), 3)} for r in ranked.itertuples()]}
