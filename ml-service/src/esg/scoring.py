"""ESG performance score (blueprint 10 §1), methodology version from config/esg_methodology.json.

For ONE fiscal year, cross-sectionally:
  1. indicator percentile (0–100, 100 = best) within the sector when it has ≥ minPeers companies
     disclosing that indicator, else within the whole universe; values winsorised at 5/95 first;
     "lower is better" indicators are flipped.
  2. pillar P = Σ wᵢ·dᵢ·sᵢ / Σ wᵢ·dᵢ over DISCLOSED indicators (dᵢ = 1 if disclosed);
     completeness c = Σ wᵢ·dᵢ / Σ wᵢ.  Missing data is never scored as zero.
  3. shrinkage: P̃ = c·P + (1 − c)·median(P of peers). A company that disclosed little is pulled
     toward the typical score instead of being ranked on two lucky numbers.
  4. ESG = Σ W_pillar · P̃ − controversy deduction (always 0: controversy tracking is out of scope).
  5. confidence = mean(c) × freshness × (0.8 + 0.2 × assurance), shown BESIDE the score.

ESG performance is not data reliability: reliability is computed separately (reliability.py).
"""
from __future__ import annotations

from statistics import median

import numpy as np

ASSURANCE_LEVEL = {"reasonable": 1.0, "limited": 0.5, "none": 0.0}


def _percentiles(values: dict[str, float], lo_hi: tuple[float, float], higher_better: bool) -> dict[str, float]:
    """Mid-rank percentile of each value among `values` after winsorising (ties share a rank)."""
    arr = np.array(list(values.values()), dtype=float)
    lo, hi = np.percentile(arr, lo_hi)
    clipped = np.clip(arr, lo, hi)
    n = len(clipped)
    out = {}
    for sym, v in zip(values, clipped):
        less = float(np.sum(clipped < v))
        equal = float(np.sum(clipped == v))
        pct = 100.0 * (less + 0.5 * equal) / n
        out[sym] = pct if higher_better else 100.0 - pct
    return out


def indicator_scores(companies: list[dict], method: dict) -> tuple[dict, dict]:
    """companies: [{symbol, sector, indicators{key: value|None}}].
    Returns ({key: {symbol: percentile}}, {key: {symbol: peer group}})."""
    min_peers = method["minPeersForSector"]
    lo_hi = tuple(method["winsorPercentiles"])
    scores, groups = {}, {}
    for ind in method["indicators"]:
        key, higher = ind["key"], ind["direction"] == "higher"
        have = {c["symbol"]: c["indicators"][key] for c in companies if c["indicators"].get(key) is not None}
        scores[key], groups[key] = {}, {}
        if len(have) < 2:  # a percentile of one company means nothing
            continue
        universe = _percentiles(have, lo_hi, higher)
        by_sector: dict[str, dict[str, float]] = {}
        sector_of = {c["symbol"]: c.get("sector") for c in companies}
        for sym, v in have.items():
            by_sector.setdefault(sector_of[sym], {})[sym] = v
        for sector, vals in by_sector.items():
            if len(vals) >= min_peers:
                pct = _percentiles(vals, lo_hi, higher)
                for sym in vals:
                    scores[key][sym], groups[key][sym] = pct[sym], f"sector:{sector}"
            else:
                for sym in vals:
                    scores[key][sym], groups[key][sym] = universe[sym], "universe"
    return scores, groups


def _peer_median(values: dict[str, float], sector_of: dict[str, str], sym: str, min_peers: int) -> float:
    same = [v for s, v in values.items() if sector_of.get(s) == sector_of.get(sym)]
    pool = same if len(same) >= min_peers else list(values.values())
    return float(median(pool))


def score_year(companies: list[dict], method: dict, freshness: dict[str, float] | None = None) -> dict[str, dict]:
    """companies: [{symbol, sector, indicators, assurance, excluded?}] for ONE reporting cycle.
    excluded: indicator keys flagged as a probable unit/reporting error. They are NOT scored (a wrong
    unit must not become "best in class") and count as missing for completeness.
    freshness: {symbol: 0..1} from reliability. Returns {symbol: score document body}."""
    freshness = freshness or {}
    scoring = [{**c, "indicators": {k: (None if k in (c.get("excluded") or ()) else v) for k, v in c["indicators"].items()}}
               for c in companies]
    ind_scores, groups = indicator_scores(scoring, method)
    by_pillar = {p: [i for i in method["indicators"] if i["pillar"] == p] for p in method["pillarWeights"]}
    sector_of = {c["symbol"]: c.get("sector") for c in companies}

    raw_pillars: dict[str, dict[str, float]] = {p: {} for p in by_pillar}
    completeness: dict[str, dict[str, float]] = {p: {} for p in by_pillar}
    for c in companies:
        sym = c["symbol"]
        for p, inds in by_pillar.items():
            total_w = sum(i["weight"] for i in inds)
            used = [(i["weight"], ind_scores[i["key"]][sym]) for i in inds if sym in ind_scores[i["key"]]]
            w = sum(x for x, _ in used)
            completeness[p][sym] = w / total_w
            if w > 0:
                raw_pillars[p][sym] = sum(x * s for x, s in used) / w

    min_peers = method["minPeersForSector"]
    deduction = 0.0  # no controversy data in scope (method["controversyDeduction"]["active"] is false)
    out = {}
    for c in companies:
        sym = c["symbol"]
        pillars, adjusted = {}, {}
        for p in by_pillar:
            comp = completeness[p][sym]
            raw = raw_pillars[p].get(sym)
            med = _peer_median(raw_pillars[p], sector_of, sym, min_peers) if raw_pillars[p] else None
            if med is None:
                adj = None
            elif raw is None:
                adj = med
            else:
                adj = comp * raw + (1 - comp) * med
            adjusted[p] = adj
            pillars[p] = {"raw": None if raw is None else round(raw, 1), "adjusted": None if adj is None else round(adj, 1),
                          "completeness": round(comp, 3)}
        mean_c = float(np.mean([completeness[p][sym] for p in by_pillar]))
        rated = mean_c >= method["minCompletenessToRank"] and all(v is not None for v in adjusted.values())
        esg = sum(method["pillarWeights"][p] * adjusted[p] for p in by_pillar) - deduction if rated else None
        assurance = ASSURANCE_LEVEL.get((c.get("assurance") or "none").lower(), 0.0)
        confidence = mean_c * freshness.get(sym, 1.0) * (0.8 + 0.2 * assurance)
        drivers = sorted(
            ({"key": i["key"], "pillar": i["pillar"], "percentile": round(ind_scores[i["key"]][sym], 1),
              "peerGroup": groups[i["key"]][sym], "value": c["indicators"][i["key"]]}
             for i in method["indicators"] if sym in ind_scores[i["key"]]),
            key=lambda d: d["percentile"], reverse=True)
        out[sym] = {
            "esgScore": None if esg is None else round(max(0.0, min(100.0, esg)), 1),
            "rated": rated,
            "notRatedReason": None if rated else (
                f"Only {mean_c:.0%} of the scored information was disclosed; at least "
                f"{method['minCompletenessToRank']:.0%} is needed for a rating."),
            "pillars": pillars,
            "completeness": round(mean_c, 3),
            "confidence": round(confidence, 3),
            "controversyDeduction": deduction,
            "indicatorScores": drivers,
            "missingIndicators": [i["key"] for i in method["indicators"] if c["indicators"].get(i["key"]) is None],
            "excludedIndicators": [k for k in (c.get("excluded") or []) if c["indicators"].get(k) is not None],
            # disclosed, but fewer than 2 companies disclosed it, so there is nobody to compare with
            "unscoredIndicators": [i["key"] for i in method["indicators"]
                                   if c["indicators"].get(i["key"]) is not None and sym not in ind_scores[i["key"]]
                                   and i["key"] not in (c.get("excluded") or [])],
            "peerCount": len(companies),
        }
    # ties broken by symbol, exactly as the API sorts, so the rank column and the row order agree
    rated_syms = sorted((s for s in out if out[s]["rated"]), key=lambda s: (-out[s]["esgScore"], s))
    for rank, s in enumerate(rated_syms, 1):
        out[s]["rank"] = rank
        out[s]["rankOf"] = len(rated_syms)
    return out
