"""Unit text found in external tables → the ESG methodology's canonical units.

Only unambiguous unit words are converted (through src.esg.metrics, the same factors the scoring
uses). Ambiguous ones are flagged and left unconverted:
  * "MT" / "MtCO2e": metric tonnes in most BRSR reports, megatonnes elsewhere;
  * "ML": megalitres or millilitres;
  * a bare "joules"/"tonnes" without a prefix where the field needs one.
"""
from __future__ import annotations

import re

from src.esg.metrics import _UNITS  # the one table of conversion factors

FIELD_DIMENSION = {"energyTotal": "energy", "energyRenewable": "energy", "scope1Emissions": "ghg",
                   "scope2Emissions": "ghg", "waterWithdrawal": "water", "wasteGenerated": "mass",
                   "revenueCr": "money"}

# (regex on lower-cased text, canonical alias key in metrics._UNITS or None = ambiguous)
_PATTERNS: list[tuple[str, str | None]] = [
    (r"\bgiga ?joules?\b|\bgj\b", "gj"),
    (r"\btera ?joules?\b|\btj\b", "tj"),
    (r"\bmega ?joules?\b|\bmj\b", "mj"),
    (r"\bgwh\b", "gwh"), (r"\bmwh\b", "mwh"), (r"\bkwh\b|\bkilo ?watt ?hours?\b", "kwh"),
    (r"\bk ?tco2e?q?\b|\bkilo ?tonnes? (?:of )?co2", "ktco2e"),
    (r"\bmillion (?:metric )?tonnes? (?:of )?co2", "megatonnes co2e"),
    (r"\bmt ?co2e?q?\b|\bmillion tonnes", None),
    (r"\bt ?co2 ?e?q?\b|\btonnes? (?:of )?co2|\bmetric tonnes? (?:of )?co2", "tco2e"),
    (r"\bkilo ?-?lit(?:re|er)s?\b|\bkl\b", "kl"),
    (r"\bcubic met(?:re|er)s?\b|\bm3\b|\bm³", "m3"),
    (r"\bmega ?lit(?:re|er)s?\b", "megalitres"),
    (r"\bml\b", None),
    (r"\blit(?:re|er)s?\b", "litres"),
    (r"\bmetric tonnes?\b|\btonnes?\b|\btons?\b", "tonnes"),
    (r"\bmt\b", None),
    (r"\bkg\b|\bkilograms?\b", "kg"),
    (r"\bjoules?\b", None),
]
_COMPILED = [(re.compile(p), k) for p, k in _PATTERNS]


def find_units(text: str) -> list[tuple[str, str | None]]:
    """All unit mentions in text, in order: [(matched text, alias key or None if ambiguous)]."""
    t = (text or "").lower().replace("₂", "2")
    hits = []
    for rx, key in _COMPILED:
        for m in rx.finditer(t):
            hits.append((m.start(), m.group(0), key))
    hits.sort(key=lambda h: (h[0], -len(h[1])))  # at the same position the longer phrase wins
    out, last_end = [], -1
    for start, txt, key in hits:  # drop overlaps (e.g. 'tonnes' inside 'tonnes of co2')
        if start < last_end:
            continue
        out.append((txt, key))
        last_end = start + len(txt)
    return out


def resolve(field: str, *texts: str) -> tuple[str | None, str | None, str]:
    """Searches texts in priority order (value cell, row label, table header) and returns
    (unit as printed, alias key, status). status: ok | ambiguous | wrong_dimension | not_found."""
    dim = FIELD_DIMENSION[field]
    for text in texts:
        hits = find_units(text)
        if not hits:
            continue
        relevant = [(t, k) for t, k in hits if k is None or _UNITS[k][0] == dim
                    or (dim == "ghg" and k == "tonnes")]
        if not relevant:
            continue
        keys = {k for _, k in relevant}
        if None in keys:
            return relevant[0][0], None, "ambiguous"
        if len(keys) > 1:
            return ", ".join(t for t, _ in relevant), None, "ambiguous"
        txt, key = relevant[0]
        if dim == "ghg" and key == "tonnes":
            key = "tco2e"  # "tonnes" in an emissions row = tonnes of CO2-equivalent
        return txt, key, "ok"
    return None, None, "not_found"


def to_canonical(field: str, value: float, key: str) -> float:
    dim, factor = _UNITS[key]
    if dim != FIELD_DIMENSION[field]:
        raise ValueError(f"{key} is not a {FIELD_DIMENSION[field]} unit")
    return value * factor
