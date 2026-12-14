"""Narrative text of the official BRSR XBRL filings → passages and sentences.

Only current-year text facts are used. Text blocks can hold escaped HTML: tags are stripped and
entities decoded. Web links, "Yes/No" answers and short labels are skipped. Each passage keeps the
XBRL element it came from (its BRSR question), which is what the retrieval benchmark uses as the
ground truth topic.
"""
from __future__ import annotations

import html
import re
from pathlib import Path

from src.core.config import SERVICE_ROOT
from src.esg import brsr_xbrl
from src.fundamentals.statements import fiscal_year_label

XBRL_DIR = SERVICE_ROOT / "data" / "raw" / "brsr"
_TAG = re.compile(r"<[^>]+>")
_URL = re.compile(r"https?://\S+|www\.\S+", re.I)
_SENT = re.compile(r"(?<=[.!?])\s+(?=[A-Z(\"'])")
_WS = re.compile(r"\s+")
MIN_CHARS = 60
SKIP_ELEMENTS = ("WebLink", "Weblink", "WebSite", "Website", "Url")


def clean(text: str) -> str:
    t = html.unescape(html.unescape(text or ""))
    t = _TAG.sub(" ", t)
    return _WS.sub(" ", t).strip()


def sentences(text: str) -> list[str]:
    out = []
    for s in _SENT.split(text):
        s = s.strip(" •-–*")
        if len(s) >= 25 and re.search(r"[a-zA-Z]{3}", s):
            out.append(s if len(s) <= 600 else s[:600])
    return out


def passages(text: str, max_words: int = 90) -> list[str]:
    """Consecutive sentences grouped into passages of at most ~max_words words."""
    out, cur, n = [], [], 0
    for s in sentences(text):
        w = len(s.split())
        if cur and n + w > max_words:
            out.append(" ".join(cur))
            cur, n = [], 0
        cur.append(s)
        n += w
    if cur:
        out.append(" ".join(cur))
    return out


def filing_text(path: Path) -> tuple[dict, list[dict]]:
    """(identity, [{element, text}]) for the filing's current year, de-duplicated."""
    f = brsr_xbrl.parse_filing(path)
    ident = f["identity"]
    end = ident.get("DateOfEndOfFinancialYear")
    seen, out = set(), []
    for x in f["facts"]:
        if x["end"] != end or any(k in x["element"] for k in SKIP_ELEMENTS):
            continue
        t = clean(x["value"])
        if len(t) < MIN_CHARS or _URL.fullmatch(t) or not re.search(r"[a-zA-Z]{4}", t):
            continue
        t = _URL.sub("", t).strip()
        key = (x["element"], t[:200])
        if key in seen:
            continue
        seen.add(key)
        out.append({"element": x["element"], "text": t})
    return ident, out


def corpus(symbols: set[str] | None = None, xbrl_dir: Path = XBRL_DIR) -> list[dict]:
    """Passages of every filing: {symbol, fiscalYear, element, passageId, text}."""
    from datetime import date
    rows = []
    for p in sorted(xbrl_dir.glob("*.xml")):
        try:
            ident, facts = filing_text(p)
        except Exception:
            continue
        sym = (ident.get("NSESymbol") or "").strip().upper()
        sym = {"LTIM": "LTM"}.get(sym, sym)
        if not sym or (symbols and sym not in symbols) or not ident.get("DateOfEndOfFinancialYear"):
            continue
        fy = fiscal_year_label(date.fromisoformat(ident["DateOfEndOfFinancialYear"]))
        k = 0
        for fact in facts:
            for ptxt in passages(fact["text"]):
                rows.append({"symbol": sym, "fiscalYear": fy, "element": fact["element"], "passageId": f"{sym}-{k}", "text": ptxt})
                k += 1
    return rows
