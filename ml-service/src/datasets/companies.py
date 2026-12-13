"""Company identity map (NSE symbol ↔ CIN ↔ name) and the official XBRL reference values.

Built from the official BRSR XBRL filings already in data/raw/brsr (identity facts), plus the
universe file for companies without a filing. Matching order for an external row:
CIN (exact) → NSE symbol (exact, including known renames) → exact normalised name. No fuzzy
matching: an unmatched row is reported, never guessed.
"""
from __future__ import annotations

import csv
import json
from dataclasses import dataclass, field
from pathlib import Path

from src.core.config import SERVICE_ROOT
from src.esg import brsr_xbrl, ingest
from src.esg.metrics import load_methodology
from src.fundamentals.statements import fiscal_year_label

XBRL_DIR = SERVICE_ROOT / "data" / "raw" / "brsr"
UNIVERSE = SERVICE_ROOT / "config" / "universe.json"
# NSE renames seen in external datasets: old ticker → ECONEX ticker.
RENAMES = {"LTIM": "LTM"}


def norm_name(name: str | None) -> str:
    n = "".join(ch for ch in (name or "").lower().replace("&", " and ") if ch.isalnum() or ch == " ")
    for suffix in (" limited", " ltd", " ltd."):
        n = n.removesuffix(suffix)
    return " ".join(n.split())


@dataclass
class CompanyMap:
    universe: list[str]
    sectors: dict[str, str]
    cin: dict[str, str] = field(default_factory=dict)         # CIN → symbol
    names: dict[str, str] = field(default_factory=dict)       # normalised name → symbol
    info: dict[str, dict] = field(default_factory=dict)       # symbol → {cin, name, sector}

    def match(self, symbol: str | None = None, cin: str | None = None, name: str | None = None) -> tuple[str | None, str | None]:
        """(ECONEX symbol, how it matched) or (None, None)."""
        c = (cin or "").strip().upper()
        if c and c in self.cin:
            return self.cin[c], "cin"
        s = (symbol or "").strip().upper()
        s = RENAMES.get(s, s)
        if s in self.sectors:
            return s, "symbol"
        n = norm_name(name)
        if n and n in self.names:
            return self.names[n], "name"
        return None, None

    def rows(self) -> list[dict]:
        return [{"symbol": s, "sector": self.sectors[s], "cin": self.info.get(s, {}).get("cin"),
                 "name": self.info.get(s, {}).get("name"), "hasOfficialBrsr": bool(self.info.get(s, {}).get("cin"))}
                for s in self.universe]


def load_reference(xbrl_dir: Path = XBRL_DIR) -> tuple[CompanyMap, dict[tuple[str, str], dict]]:
    """(company map, official values {(symbol, FY): {field: value}}). Each filing gives its own year
    and, from the prior-year column, the year before (only fields the mapping reads for both years)."""
    uni = json.loads(UNIVERSE.read_text(encoding="utf-8"))
    sectors = {c["symbol"]: c["sector"] for c in uni["companies"]}
    cmap = CompanyMap(list(sectors), sectors)
    method, mapping = load_methodology(), ingest.load_mapping()
    ref: dict[tuple[str, str], dict] = {}
    for p in sorted(xbrl_dir.glob("*.xml")):
        try:
            x = brsr_xbrl.extract(p, mapping, method)
        except Exception:
            continue
        ident = x["identity"]
        sym = (ident.get("NSESymbol") or "").strip().upper()
        sym = RENAMES.get(sym, sym)
        if sym not in sectors or not x["periodEnd"]:
            continue
        cin = (ident.get("CorporateIdentityNumber") or "").strip().upper()
        cmap.info[sym] = {"cin": cin or None, "name": ident.get("NameOfTheCompany")}
        if cin:
            cmap.cin[cin] = sym
        if ident.get("NameOfTheCompany"):
            cmap.names[norm_name(ident["NameOfTheCompany"])] = sym
        fy = fiscal_year_label(x["periodEnd"])
        ref[(sym, fy)] = {"basis": "current_year", "boundary": ident.get("ReportingBoundary"), **x["raw"]}
        prev_fy = f"FY{int(fy[2:]) - 1:02d}"
        if x["previousRaw"] and (sym, prev_fy) not in ref:
            ref[(sym, prev_fy)] = {"basis": "prior_year_column", "boundary": ident.get("ReportingBoundary"), **x["previousRaw"]}
    return cmap, ref


def write_map(cmap: CompanyMap, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["symbol", "sector", "cin", "name", "hasOfficialBrsr"])
        w.writeheader()
        w.writerows(cmap.rows())
