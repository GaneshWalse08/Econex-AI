"""ESG data reliability (module M20): how much can we trust the NUMBERS, not how good the company is.

Sub-scores (0–100 each; a sub-score that cannot be computed is left out and the weights of the
others are renormalised):
  completeness        share of the methodology's indicator weight that was disclosed
  freshness           100 if the reporting period ended ≤ 12 months ago, 0 at ≥ 36, linear between
  assurance           reasonable / limited / none (independent check of the numbers)
  unitConsistency     intensity values far outside the universe (robust z on log scale) suggest a
                      unit slip (e.g. kWh typed as GJ); needs ≥ 5 companies with the indicator
  internalConsistency parts that exceed their whole, negative values
  plausibility        year-on-year jump larger than ×3 (or below ÷3) versus the previous year
  sourceType          machine-readable XBRL vs manual transcription from a PDF

Stored in `esgdataquality`, never multiplied into the ESG score.
"""
from __future__ import annotations

import math
from datetime import date, datetime, timezone
from statistics import median

from src.esg.metrics import consistency_checks

INTENSITY_KEYS = ("ghgIntensity", "energyIntensity", "waterIntensity", "wasteIntensity")


def months_between(earlier: date, later: date) -> float:
    return (later.year - earlier.year) * 12 + (later.month - earlier.month) + (later.day - earlier.day) / 30.0


def freshness_score(period_end: date, today: date, full_months: int, zero_months: int) -> float:
    m = months_between(period_end, today)
    if m <= full_months:
        return 100.0
    if m >= zero_months:
        return 0.0
    return 100.0 * (zero_months - m) / (zero_months - full_months)


def unit_outliers(companies: list[dict], z_limit: float, min_n: int = 5) -> dict[str, list[str]]:
    """{symbol: [intensity keys whose log-value robust z exceeds z_limit]} for ONE fiscal year."""
    flagged: dict[str, list[str]] = {}
    for key in INTENSITY_KEYS:
        vals = {c["symbol"]: math.log10(c["indicators"][key]) for c in companies
                if c["indicators"].get(key) is not None and c["indicators"][key] > 0}
        if len(vals) < min_n:
            continue
        med = median(vals.values())
        mad = median(abs(v - med) for v in vals.values())
        if mad == 0:
            continue
        for sym, v in vals.items():
            if abs(0.6745 * (v - med) / mad) > z_limit:
                flagged.setdefault(sym, []).append(key)
    return flagged


def assess(company: dict, method: dict, today: date, previous: dict | None, outliers: list[str] | None,
           unit_checked: bool) -> dict:
    """company: {symbol, periodEnd(date), raw, indicators, assurance, sourceType}.
    previous: the same company's indicators for the previous fiscal year, if stored."""
    cfg = method["reliability"]
    sub: dict[str, float | None] = {}
    issues: list[dict] = []

    total_w = sum(method["pillarWeights"][i["pillar"]] * i["weight"] for i in method["indicators"])
    disclosed_w = sum(method["pillarWeights"][i["pillar"]] * i["weight"] for i in method["indicators"]
                      if company["indicators"].get(i["key"]) is not None)
    sub["completeness"] = 100.0 * disclosed_w / total_w
    missing = [i["label"] for i in method["indicators"] if company["indicators"].get(i["key"]) is None]
    if missing:
        issues.append({"type": "missing", "severity": "info",
                       "message": f"{len(missing)} of {len(method['indicators'])} scored items were not disclosed or not "
                                  f"loaded: {', '.join(missing)}."})

    pe = company.get("periodEnd")
    sub["freshness"] = freshness_score(pe, today, cfg["freshnessFullMonths"], cfg["freshnessZeroMonths"]) if pe else None
    if sub["freshness"] is not None and sub["freshness"] < 100:
        issues.append({"type": "stale", "severity": "warning",
                       "message": f"The report covers a period that ended {months_between(pe, today):.0f} months ago."})

    level = (company.get("assurance") or "none").lower()
    sub["assurance"] = float(cfg["assuranceScores"].get(level, cfg["assuranceScores"]["none"]))
    if level == "none":
        issues.append({"type": "unassured", "severity": "info",
                       "message": "No independent assurance: nobody outside the company checked these numbers."})

    if unit_checked:
        flagged = outliers or []
        checked = [k for k in INTENSITY_KEYS if company["indicators"].get(k)]
        sub["unitConsistency"] = 100.0 * (1 - len(flagged) / len(checked)) if checked else None
        for k in flagged:
            issues.append({"type": "unit", "severity": "warning",
                           "message": f"{k} is far outside the range of other companies. It may be a unit mistake "
                                      "(e.g. kWh written as GJ) or a genuinely unusual business. Check the source page."})
    else:
        sub["unitConsistency"] = None

    applied, problems = consistency_checks(company["raw"])
    sub["internalConsistency"] = 100.0 * (1 - len(problems) / applied) if applied else None
    issues += [{"type": "inconsistent", "severity": "warning", "message": m} for m in problems]

    if previous:
        compared, jumps = 0, []
        f = cfg["plausibilityJumpFactor"]
        for k, v in company["indicators"].items():
            pv = previous.get(k)
            if v is None or pv is None or v <= 0 or pv <= 0:
                continue
            compared += 1
            if v / pv > f or pv / v > f:
                jumps.append(k)
        sub["plausibility"] = 100.0 * (1 - len(jumps) / compared) if compared else None
        for k in jumps:
            issues.append({"type": "jump", "severity": "warning",
                           "message": f"{k} changed by more than {f}× versus the previous year. This can be real (a merger, "
                                      "a new plant) or a reporting change. Check the report's explanation."})
    else:
        sub["plausibility"] = None

    sub["sourceType"] = float(cfg["sourceTypeScores"].get(company.get("sourceType") or "manual", 80))

    w = cfg["weights"]
    avail = {k: v for k, v in sub.items() if v is not None}
    overall = sum(w[k] * v for k, v in avail.items()) / sum(w[k] for k in avail)
    band = "High" if overall >= 75 else "Medium" if overall >= 50 else "Low"
    return {
        "reliabilityScore": round(overall, 1),
        "band": band,
        "subScores": {k: None if v is None else round(v, 1) for k, v in sub.items()},
        "notComputed": [k for k, v in sub.items() if v is None],
        "issues": issues,
        "freshnessFactor": None if sub["freshness"] is None else round(sub["freshness"] / 100, 3),
        "assessedAt": datetime.now(timezone.utc),
    }
