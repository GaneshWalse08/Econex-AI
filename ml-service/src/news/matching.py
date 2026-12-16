"""Company matching engine: which of our companies is an article about, and which does it only mention?

A link needs the company's NAME in text we hold. The provider's own company tags are never used: in testing,
Marketaux tagged a GST guide as Infosys news and a Kotak story as Axis Bank.

  about      the headline names the company, and the headline is not a list or market round-up
  mentioned  the headline is a round-up or list that names it, or only the description, snippet or quoted
             sentences name it

Only "about" links feed FinBERT, the company mood and Module 7. The rules prefer missing a story to linking a wrong one.
"""
from __future__ import annotations

import re

from src.news.aliases import NAMES, matchers, title_mentions
from src.news.providers.base import Article

MAX_COMPANIES = 3  # a headline naming more companies than this is a list
ROUNDUP = re.compile(
    r"\b(stocks?|shares|scrips?) (to|in) (watch|buy|sell|track|focus|news)\b|\b(stocks?|shares) that\b|\b(top|biggest) (gainers?|losers?|picks?)\b|"
    r"\b(gainers|losers)\b|\bamong \d+ (stocks|shares|companies)\b|\b\d+ (stocks|shares|companies|largecaps?|midcaps?|smallcaps?)\b|\btrend watch\b|"
    r"\b(closing|opening) bell\b|\bmarkets? (today|live|wrap|outlook|update|ahead)\b|\bstock markets?\b|\btrade setup\b|"
    r"\bbuzzing (stocks|shares)\b|\b(MFs|FIIs|DIIs|FPIs|mutual funds)\b|\bQ[1-4] results (today|live)\b|\bearnings today\b|\bm-?cap of\b|"
    r"\bmost[- ]valued (firms|companies)\b|\bbulk deals\b|\bblock deals today\b|\bdividend stocks\b", re.I)
INDEX = re.compile(r"\b(sensex|nifty|bse|d-street|dalal street)\b", re.I)


def _position(symbol: str, name: str, title: str) -> int:
    m = next(rx for n, rx in matchers()[symbol][0] if n == name).search(title)
    return m.start() if m else len(title)


def _sentence(symbol: str, name: str, text: str) -> str:
    """The stretch of text that names the company: kept as evidence."""
    i = _position(symbol, name, text)
    return text[max(0, i - 80): i + len(name) + 80].strip()


def match(a: Article) -> list[dict]:
    """Links for one article: symbol, relation, matched name, where it was found, the evidence text and the rule used."""
    in_title = {s: n for s in NAMES if (n := title_mentions(s, a.title))}
    links = []
    for s, n in in_title.items():
        index = INDEX.search(a.title)
        if ROUNDUP.search(a.title):
            rel, rule = "mentioned", "round_up_headline"
        elif len(in_title) > MAX_COMPANIES:
            rel, rule = "mentioned", "headline_lists_companies"
        elif index and index.start() < _position(s, n, a.title):
            rel, rule = "mentioned", "market_index_headline"
        else:
            rel, rule = "about", "named_in_headline"
        links.append({"symbol": s, "relation": rel, "matchedName": n, "matchedIn": "title", "evidence": a.title, "rule": rule})
    for where, text in [("description", a.description), ("snippet", a.snippet), *(("quoted sentence", h) for h in a.highlights)]:
        for s in NAMES if text else ():
            if s not in in_title and not any(x["symbol"] == s for x in links) and (n := title_mentions(s, text)):
                links.append({"symbol": s, "relation": "mentioned", "matchedName": n, "matchedIn": where,
                              "evidence": _sentence(s, n, text), "rule": "named_in_text_only"})
    return links


def unverified_tags(a: Article, links: list[dict]) -> list[str]:
    """Provider tags for our companies that our own matching could not confirm. Stored for checking, never linked."""
    ours = {str(t.get("symbol") or "").rsplit(".", 1)[0].removesuffix("-BL") for t in a.provider_tags}
    return sorted((ours & set(NAMES)) - {x["symbol"] for x in links})
