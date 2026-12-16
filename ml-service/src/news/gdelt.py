"""Collect company news headlines from the GDELT DOC 2.0 API (free; any use with a citation to the
GDELT Project, https://www.gdeltproject.org).

For every company and month: one query with the company's names, Indian English-language sources.
What is stored is what GDELT returns: headline, link, source domain and the time GDELT first saw the
article (UTC). No article text is fetched from the publishers.

Politeness and resumability:
  * one request every 10 seconds (GDELT asks for at most one per 5 s), a generic User-Agent;
  * on HTTP 429 or a "please limit requests" reply: wait 5, then 15, then 30 minutes; if GDELT still
    refuses, STOP (GdeltRefused) and keep everything collected so far: never hammer the API;
  * every reply is cached as JSON under data/raw/news/gdelt/<SYMBOL>/<start>_<end>.json, so a
    stopped run continues where it ended;
  * GDELT returns at most 250 articles per query; a window that hits the cap is split in two
    (down to 2 days) so busy companies are not cut off.

  python -m src.news.gdelt collect [--months 12] [--symbols INFY,TCS]
  python -m src.news.gdelt build            # raw replies → the common news store (src.news.store)
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from src.core.config import SERVICE_ROOT
from src.news.aliases import NAMES, gdelt_query

log = logging.getLogger("news.gdelt")
API = "https://api.gdeltproject.org/api/v2/doc/doc"
UA = "research-data-client/1.0"
RAW = SERVICE_ROOT / "data" / "raw" / "news" / "gdelt"
PROCESSED = SERVICE_ROOT / "data" / "processed" / "news"
GAP_S = 10.0  # GDELT allows one request per 5 s; we stay at half that rate
BACKOFF_S = (300, 900, 1800)  # after a refusal: 5, 15, 30 minutes, then stop
MAX_RECORDS = 250
MIN_WINDOW = timedelta(days=2)
_NO_SHORT: set[str] = set()  # companies whose short names GDELT refused in this run
_last = 0.0


def _fmt(d: datetime) -> str:
    return d.strftime("%Y%m%d%H%M%S")


class GdeltRefused(RuntimeError):
    pass


def _get(params: dict) -> dict:
    global _last
    url = f"{API}?{urllib.parse.urlencode(params)}"
    refusals = 0
    for attempt in range(8):
        wait = GAP_S - (time.monotonic() - _last)
        if wait > 0:
            time.sleep(wait)
        _last = time.monotonic()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r:
                body = r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code == 429:
                if refusals >= len(BACKOFF_S):
                    raise GdeltRefused("GDELT is still refusing requests; stopped. Run collect again later: it resumes.")
                log.warning("  GDELT refused (429); waiting %d min", BACKOFF_S[refusals] // 60)
                time.sleep(BACKOFF_S[refusals])
                refusals += 1
                continue
            raise
        except (urllib.error.URLError, TimeoutError) as e:
            log.warning("  network error (%s), retrying in 30 s", e)
            time.sleep(30)
            continue
        if body.lstrip().startswith("Please limit"):
            if refusals >= len(BACKOFF_S):
                raise GdeltRefused("GDELT is still asking to slow down; stopped. Run collect again later: it resumes.")
            log.warning("  GDELT asked to slow down; waiting %d min", BACKOFF_S[refusals] // 60)
            time.sleep(BACKOFF_S[refusals])
            refusals += 1
            continue
        if not body.strip():
            return {"articles": []}
        try:
            return json.loads(body)
        except json.JSONDecodeError:
            # GDELT replies in plain text for some query errors (e.g. a term that is too common)
            return {"articles": [], "error": body[:300]}
    raise GdeltRefused("GDELT kept failing; stopped. Run collect again later: it resumes.")


def fetch_window(symbol: str, start: datetime, end: datetime) -> list[dict]:
    """All articles for one company in [start, end), splitting windows that hit the 250 cap."""
    d = RAW / symbol.replace("&", "_")
    d.mkdir(parents=True, exist_ok=True)
    f = d / f"{_fmt(start)}_{_fmt(end)}.json"
    if f.exists():
        reply = json.loads(f.read_text(encoding="utf-8"))
    else:
        query = gdelt_query(symbol, short_terms=symbol not in _NO_SHORT)
        if query is None:
            return []
        reply = _get({"query": f"{query} sourcecountry:IN sourcelang:english", "mode": "artlist",
                      "maxrecords": MAX_RECORDS, "format": "json", "sort": "datedesc",
                      "startdatetime": _fmt(start), "enddatetime": _fmt(end)})
        reply["_fetchedAt"] = datetime.now(timezone.utc).isoformat()
        if reply.get("error"):
            # a query GDELT cannot run is logged, never cached; a "too short" refusal is retried once
            # without the short names, and that choice is remembered for the rest of the run
            log.warning("  %s %s–%s: GDELT error: %s", symbol, start.date(), end.date(), reply["error"].strip())
            if "short" in reply["error"].lower() and symbol not in _NO_SHORT:
                _NO_SHORT.add(symbol)
                return fetch_window(symbol, start, end)
            return []
        reply["_query"] = query
        f.write_text(json.dumps(reply, ensure_ascii=False), encoding="utf-8")
    arts = reply.get("articles") or []
    if len(arts) >= MAX_RECORDS and end - start > MIN_WINDOW:
        mid = start + (end - start) / 2
        return fetch_window(symbol, start, mid) + fetch_window(symbol, mid, end)
    return arts


def month_windows(months: int, today: datetime) -> list[tuple[datetime, datetime]]:
    end = today.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
    first = (end.replace(day=1) - timedelta(days=1)).replace(day=1)
    for _ in range(months - 1):
        first = (first - timedelta(days=1)).replace(day=1)
    out, s = [], first
    while s < end:
        nxt = (s + timedelta(days=32)).replace(day=1)
        out.append((s, min(nxt, end)))
        s = nxt
    return out


def collect(months: int, symbols: list[str] | None) -> dict:
    today = datetime.now(timezone.utc)
    syms = symbols or sorted(NAMES)
    wins = month_windows(months, today)
    # the current month is still growing: its cached replies (including split halves) are re-fetched
    cur_start = wins[-1][0]
    stats = {"symbols": len(syms), "windows": len(wins), "articles": 0}
    for i, s in enumerate(syms, 1):
        d = RAW / s.replace("&", "_")
        if d.exists():
            for p in d.glob("*.json"):
                if p.name >= _fmt(cur_start):  # file names start with the window start time
                    p.unlink()
        n = sum(len(fetch_window(s, a, b)) for a, b in wins)
        stats["articles"] += n
        log.info("  %d/%d %s: %d articles", i, len(syms), s, n)
    return stats


def _seen(s: str) -> datetime:
    return datetime.strptime(s, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)


def build(write_db: bool = True) -> dict:
    """Saved GDELT replies → the common store (same matching and duplicate rules as every provider)."""
    from src.news import store
    from src.news.providers.gdelt_provider import saved_articles
    arts = saved_articles()
    if not write_db:
        return {"rawArticles": len(arts)}
    from src.core.db import get_db
    db = get_db()
    return {**store.ingest(db, arts, "backfill"), "about": store.export_about(db)}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("cmd", choices=["collect", "build"])
    p.add_argument("--months", type=int, default=12)
    p.add_argument("--symbols")
    p.add_argument("--no-db", action="store_true")
    a = p.parse_args()
    if a.cmd == "collect":
        log.info("result: %s", collect(a.months, a.symbols.split(",") if a.symbols else None))
    else:
        log.info("result: %s", build(not a.no_db))


if __name__ == "__main__":
    main()
