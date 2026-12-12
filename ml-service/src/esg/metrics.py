"""ESG raw fields → canonical units → derived indicators (pure functions).

Raw fields are what a BRSR report states (e.g. Scope 1 emissions in tCO2e, total energy in GJ).
Indicators are what we score (e.g. emissions per ₹ crore of revenue). A missing raw field is
`None` and stays missing: it is never treated as zero. A disclosed zero (e.g. 0 fatalities) is a
real value.
"""
from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path

METHODOLOGY_PATH = Path(__file__).resolve().parents[2] / "config" / "esg_methodology.json"

# Unit aliases → (dimension, factor to the canonical unit of that dimension).
_UNITS: dict[str, tuple[str, float]] = {
    # money → ₹ crore
    "₹ crore": ("money", 1), "inr crore": ("money", 1), "rs crore": ("money", 1), "crore": ("money", 1),
    "₹ lakh": ("money", 0.01), "inr lakh": ("money", 0.01), "lakh": ("money", 0.01),
    "₹ million": ("money", 0.1), "inr million": ("money", 0.1),
    "₹": ("money", 1e-7), "inr": ("money", 1e-7), "rupees": ("money", 1e-7),
    # emissions → tCO2e
    "tco2e": ("ghg", 1), "tonnes co2e": ("ghg", 1), "t co2e": ("ghg", 1), "ktco2e": ("ghg", 1e3), "mtco2e": ("ghg", 1e6),
    # energy → GJ
    "gj": ("energy", 1), "mj": ("energy", 1e-3), "tj": ("energy", 1e3), "kwh": ("energy", 0.0036),
    "mwh": ("energy", 3.6), "gwh": ("energy", 3600),
    # water → kL (1 kL = 1 m³)
    "kl": ("water", 1), "m3": ("water", 1), "m³": ("water", 1), "megalitres": ("water", 1e3), "litres": ("water", 1e-3),
    # mass → tonnes
    "tonnes": ("mass", 1), "t": ("mass", 1), "mt": ("mass", 1), "metric tonnes": ("mass", 1), "kg": ("mass", 1e-3),
    # dimensionless
    "people": ("people", 1), "count": ("count", 1), "number": ("count", 1), "%": ("percent", 1),
    "per million hours": ("rate_mh", 1),
}
# Canonical unit of each dimension, as written in the methodology file.
_CANONICAL = {"₹ crore": "money", "tco2e": "ghg", "gj": "energy", "kl": "water", "tonnes": "mass",
              "people": "people", "count": "count", "%": "percent", "per million hours": "rate_mh"}


@lru_cache
def load_methodology(path: str | None = None) -> dict:
    m = json.loads(Path(path or METHODOLOGY_PATH).read_text(encoding="utf-8"))
    for pillar in m["pillarWeights"]:
        total = sum(i["weight"] for i in m["indicators"] if i["pillar"] == pillar)
        if abs(total - 1) > 1e-9:
            raise ValueError(f"indicator weights of pillar {pillar} sum to {total}, expected 1")
    if abs(sum(m["pillarWeights"].values()) - 1) > 1e-9:
        raise ValueError("pillar weights must sum to 1")
    return m


def to_canonical(field: str, value: float, unit: str | None, method: dict) -> float:
    """Converts a reported value to the field's canonical unit, or raises ValueError."""
    spec = method["rawFields"].get(field)
    if spec is None:
        raise ValueError(f"unknown field '{field}'")
    target_dim = _CANONICAL[spec["unit"].lower()]
    u = (unit or spec["unit"]).strip().lower()
    if u not in _UNITS:
        raise ValueError(f"unknown unit '{unit}' for {field} (expected {spec['unit']})")
    dim, factor = _UNITS[u]
    if dim != target_dim:
        raise ValueError(f"unit '{unit}' cannot be converted to {spec['unit']} for {field}")
    return value * factor


def _ratio(a, b, scale=1.0):
    if a is None or b is None or b <= 0:
        return None
    v = a / b * scale
    return v if math.isfinite(v) else None


def derive_indicators(raw: dict[str, float | None]) -> dict[str, float | None]:
    """raw: canonical-unit values (None = not disclosed). Returns every indicator key."""
    g = raw.get
    ghg = None if g("scope1Emissions") is None or g("scope2Emissions") is None else g("scope1Emissions") + g("scope2Emissions")
    return {
        "ghgIntensity": _ratio(ghg, g("revenueCr")),
        "energyIntensity": _ratio(g("energyTotal"), g("revenueCr")),
        "renewableShare": _ratio(g("energyRenewable"), g("energyTotal"), 100),
        "waterIntensity": _ratio(g("waterWithdrawal"), g("revenueCr")),
        "wasteIntensity": _ratio(g("wasteGenerated"), g("revenueCr")),
        "wasteRecoveredShare": _ratio(g("wasteRecovered"), g("wasteGenerated"), 100),
        "womenWorkforceShare": _ratio(g("employeesWomen"), g("employeesTotal"), 100),
        "ltifr": g("ltifr"),
        "fatalityRate": _ratio(g("fatalities"), g("employeesTotal"), 10_000),
        "turnoverRate": g("turnoverRate"),
        "independentDirectorShare": _ratio(g("independentDirectors"), g("boardSize"), 100),
        "womenDirectorShare": _ratio(g("womenDirectors"), g("boardSize"), 100),
        "finesPenalties": g("finesPenalties"),
        "dataBreaches": g("dataBreaches"),
    }


# (part, whole, plain-language message) — a part can never exceed its whole.
_PART_WHOLE = [
    ("energyRenewable", "energyTotal", "Renewable energy is larger than total energy."),
    ("employeesWomen", "employeesTotal", "Women employees are more than total employees."),
    ("independentDirectors", "boardSize", "Independent directors are more than the whole board."),
    ("womenDirectors", "boardSize", "Women directors are more than the whole board."),
    ("wasteRecovered", "wasteGenerated", "Recovered waste is larger than waste generated (possible if old waste was "
                                         "also processed, but worth checking)."),
]


def consistency_checks(raw: dict[str, float | None]) -> tuple[int, list[str]]:
    """Internal-consistency checks that can be applied. Returns (checks applied, issues found)."""
    applied, issues = 0, []
    for part, whole, msg in _PART_WHOLE:
        if raw.get(part) is not None and raw.get(whole) is not None:
            applied += 1
            if raw[part] > raw[whole]:
                issues.append(msg)
    for field, v in raw.items():
        if v is not None:
            applied += 1
            if v < 0:
                issues.append(f"{field} is negative.")
    pct = raw.get("turnoverRate")
    if pct is not None and pct > 100:
        issues.append("Employee turnover is above 100%. Check whether it was entered as a percentage.")
    return applied, issues
