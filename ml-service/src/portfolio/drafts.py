"""Module 9: ready-made portfolio drafts. Each theme picks its companies with ONE plain rule on stored facts; the optimizer splits the money.

A theme's name says how its companies were chosen. It is not a forecast: "past_winners" holds the shares that rose most in the
last 3 years, which does not mean they will rise again. A company without the fact a theme needs is left out, never guessed.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

import pandas as pd

from src.portfolio import optimizer as O
from src.portfolio import suggest as S
from src.reco import engine

SIZE, SECTOR_SIZE = 10, 8
MAX_PRICE = 15_000          # one share of a dearer company would not fit a normal amount
LIMITS, SECTOR_LIMITS = (0.20, 0.40), (0.25, 1.0)
SOUND = 40                  # financial health score (0-100) asked for where a rule alone could pick a weak company


@dataclass(frozen=True)
class Theme:
    group: str                                   # green | money | safe | sector
    reason: str                                  # how the companies were chosen, shown to the user
    score: Callable[[pd.DataFrame], pd.Series] | None = None
    sound: bool = False                          # also ask for sound finances and no loss
    per_sector: int = 2
    method: str = "balanced_risk"
    sectors: tuple[str, ...] = field(default_factory=tuple)


def _pct(s: pd.Series) -> pd.Series:
    return s.rank(pct=True) * 100


THEMES: dict[str, Theme] = {
    "greenest": Theme("green", "The 10 companies with the highest ESG scores, at most 2 from one business type.", lambda d: d["esgScore"]),
    "planet": Theme("green", "The 10 companies with the best Environment scores (energy, water, waste, emissions), at most 2 from one business type.", lambda d: d["esgE"]),
    "people": Theme("green", "The 10 companies with the best Social scores (workers, safety, customers), at most 2 from one business type.", lambda d: d["esgS"]),
    "well_run": Theme("green", "The 10 companies with the best Governance scores (how honestly and carefully a company is run), at most 2 from one business type.", lambda d: d["esgG"]),
    "green_strong": Theme("green", "The 10 companies that are best at both together: ESG score and financial health. At most 2 from one business type.",
                          lambda d: pd.concat([_pct(d["esgScore"]), _pct(d["quality"])], axis=1).min(axis=1, skipna=False), sound=True),
    "past_winners": Theme("money", "The 10 shares that rose most over the last 3 years, with sound finances, at most 2 from one business type.", lambda d: d["return3y"], sound=True),
    "growing": Theme("money", "The 10 companies whose sales and profit grew fastest last year, with sound finances, at most 2 from one business type.", lambda d: d["growth"], sound=True),
    "dividends": Theme("money", "The 10 companies that paid the most dividend for their share price, with sound finances, at most 2 from one business type.", lambda d: d["dividendYield"], sound=True),
    "low_price": Theme("money", "The 10 shares that cost least compared with the company’s profit (lowest P/E), with sound finances, at most 2 from one business type.", lambda d: d["value"], sound=True),
    "calm": Theme("safe", "The 10 shares that moved up and down least in the last year, at most 2 from one business type.", lambda d: -d["vol"], method="min_risk"),
    "strong": Theme("safe", "The 10 companies with the best financial health scores, at most 2 from one business type.", lambda d: d["quality"], sound=True),
    "giants": Theme("safe", "The 10 biggest companies by total value, at most 2 from one business type.", lambda d: d["marketCap"]),
    "banks": Theme("sector", "", sectors=("Banking", "Financial Services", "Insurance")),
    "technology": Theme("sector", "", sectors=("Information Technology", "Telecom")),
    "health": Theme("sector", "", sectors=("Pharmaceuticals", "Healthcare")),
    "energy": Theme("sector", "", sectors=("Power", "Renewable Energy", "Oil, Gas & Consumable Fuels")),
    "everyday": Theme("sector", "", sectors=("FMCG", "Consumer Durables", "Consumer Services")),
}


def past_returns(closes: pd.DataFrame) -> pd.Series:
    """Growth of each share over the last 3 years (0.5 = +50 %), for shares with at least 3 years of prices. Adjusted closes, so
    dividends count; one-day breaks (splits, demergers) do not."""
    r = O.daily_returns(closes)
    window = r.iloc[-3 * O.YEAR:]
    whole = closes.iloc[:-3 * O.YEAR].notna().any() if len(closes) > 3 * O.YEAR else pd.Series(False, index=closes.columns)
    return ((1 + window.fillna(0.0)).prod() - 1).where(whole)


def candidates(info: pd.DataFrame, key: str, return3y: pd.Series | None = None) -> dict:
    """The companies of one theme, in order, with the method and the rule. Same shape as suggest.candidates."""
    t = THEMES.get(key)
    if t is None:
        raise ValueError(f"unknown portfolio {key}")
    df = info.reset_index()
    df = df[df["lastClose"].notna() & (df["lastClose"] <= MAX_PRICE) & df["vol"].notna()].copy()
    if t.group == "sector":
        ranked = engine.score_all(df, {**S.NEUTRAL, "preferredSectors": list(t.sectors)})["hybrid"]
        ranked = ranked[ranked["sector"].isin(t.sectors)].head(SECTOR_SIZE)
        reason = f"The {len(ranked)} best-ranked companies of {', '.join(t.sectors)} in the Recommendations list for an average investor."
        limits = SECTOR_LIMITS
    else:
        df["return3y"] = df["symbol"].map(return3y) if return3y is not None else float("nan")
        df["score"] = pd.to_numeric(t.score(df), errors="coerce")
        ranked = df[df["score"].notna()]
        if t.sound:
            ranked = ranked[(ranked["quality"] >= SOUND) & ~ranked["lossMaking"].eq(True)]
        ranked = ranked.sort_values(["score", "symbol"], ascending=[False, True])
        ranked = ranked[ranked.groupby("sector").cumcount() < t.per_sector].head(SIZE)
        reason, limits = t.reason, LIMITS
    if len(ranked) < 4:
        raise ValueError("Too few companies have the data for this portfolio")
    why = ("More money goes to the shares that moved least." if t.method == "min_risk"
           else "Jumpy shares get a little less money and calm ones a little more, so no single company dominates.")
    return {"kind": key, "group": t.group, "method": t.method, "methodWhy": why, "reason": reason, "limits": limits,
            "picks": [{"symbol": r.symbol, "sector": r.sector} for r in ranked.itertuples()]}


def build_all(info: pd.DataFrame, closes: pd.DataFrame) -> list[dict]:
    """Every draft with its split of the money (parts of 1) and past facts. `closes`: all stocks, about 4 years."""
    ret = past_returns(closes)
    out = []
    for key in [*THEMES, "overall"]:
        try:
            c = {**S.candidates(info, "overall"), "group": "safe"} if key == "overall" else candidates(info, key, ret)
            max_stock, max_sector = c.pop("limits")
            symbols = [p["symbol"] for p in c["picks"]]
            b = O.build(closes.reindex(columns=symbols), info, 1e7, max_stock, max_sector, [], (c["method"],))["methods"][c["method"]]
        except ValueError:
            continue  # not enough data for this theme today: it is not shown
        if b.get("error"):
            continue
        w = {s: v for s, v in b["weights"].items() if v >= 0.005}
        price = info["lastClose"].reindex(list(w))
        # The amount from which every company gets at least about one share.
        full = float(max(price[s] / v for s, v in w.items()))
        f = b["facts"]
        out.append({**c, "holdings": [{"symbol": s, "sector": info.at[s, "sector"], "weight": v / sum(w.values())} for s, v in sorted(w.items(), key=lambda x: -x[1])],
                    "fullFrom": full, "facts": {k: f[k] for k in ("volatility", "worstFall", "pastReturn", "esgScore", "esgCovered")}})
    return out
