"""Module 6/7 news pipeline.

  python -m src.news.pipeline live [--force]     # collect → match → deduplicate → FinBERT → per-day table
  python -m src.news.pipeline world [--force]    # Finnhub world news + GDELT company headlines, then the same steps
  python -m src.news.pipeline sectors [--force]  # sector tags, sector mood and the sector-by-day table (--force: all articles again)
  python -m src.news.pipeline sweep --requests N # name searches only (normally done with leftover requests)
  python -m src.news.pipeline history-check      # how much past news the provider holds, month by month (1 request each)
  python -m src.news.pipeline rebuild            # from the saved replies: no requests spent
  python -m src.news.pipeline coverage           # what is stored for the 115 ESG companies
  python -m src.news.pipeline evaluate-matching  # our company matching against 10,753 human-labelled headlines
  python -m src.news.pipeline impact             # Module 7 test on the saved history (src.news.gal)

NEWS_PROVIDER picks the provider (default marketaux). GDELT stays available as a fallback but is not called.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
import threading

log = logging.getLogger("news.pipeline")
_ONE_AT_A_TIME = threading.Lock()  # the Indian and the world run share the same files and tables


def process(db) -> dict:
    """Everything after collection: verified links → FinBERT → per-day table, then sectors → sector-by-day table."""
    from src.news import impact, sector_impact, sectors, sentiment, store
    out = {"aboutLinks": store.export_about(db), "score": sentiment.score(True)}
    out["daily"] = impact.daily(True) if out["score"]["articles"] else {"companyDays": 0, "written": 0}
    out["sectors"] = sectors.update(db)
    out["sectorDays"] = sector_impact.build(db)
    return out


def run_live(db, force: bool = False, provider=None, **kw) -> dict:
    from src.core.config import get_settings
    from src.news import live
    from src.news.providers import get_provider
    with _ONE_AT_A_TIME:
        run = live.collect(db, provider or get_provider(get_settings().news_provider), force=force, **kw)
        return run if run["status"] == "skipped" else {**run, **process(db)}


def run_world(db, force: bool = False, provider=None) -> dict:
    """The hourly run. The two sources do not depend on each other: one failing or missing never stops the other."""
    from src.news import gal, world
    from src.news.providers.base import NotConfigured
    from src.news.providers.finnhub import FinnhubProvider
    with _ONE_AT_A_TIME:
        try:
            run = world.collect(db, provider or FinnhubProvider(), force)
        except NotConfigured as e:
            run = {"status": "not_configured", "error": str(e)}
        if run["status"] == "skipped":
            return run
        return {**run, "gdelt": gal.live(db), **process(db)}


def evaluate_matching() -> dict:
    """Our matcher against SEntFiN's human entity labels. The labels are mapped to our companies with our own name list,
    so a company called by a name we do not know is not counted as a miss: recall is for known names."""
    from datetime import datetime, timezone

    import pandas as pd

    from src.news import matching, sentiment
    from src.news.aliases import NAMES, title_mentions
    from src.news.providers.base import Article
    df = pd.read_csv(sentiment._latest("sentfin") / "SEntFiN.csv")
    tp = fp = fn = 0
    companies: set[str] = set()
    for title, dec in zip(df["Title"].astype(str), df["Decisions"]):
        gold = {s for e in sentiment.parse_decisions(dec) for s in NAMES if title_mentions(s, f"{e} Ltd shares")}
        pred = {x["symbol"] for x in matching.match(Article("test", None, title, "u", None, datetime.now(timezone.utc), "published"))}
        tp, fp, fn = tp + len(gold & pred), fp + len(pred - gold), fn + len(gold - pred)
        companies |= gold
    return {"headlines": len(df), "companies": len(companies), "correct": tp, "wrong": fp, "missed": fn,
            "precision": round(tp / (tp + fp), 3), "recall": round(tp / (tp + fn), 3)}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    for noisy in ("httpx", "huggingface_hub", "urllib3", "transformers"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="News pipeline (Modules 6 + 7)")
    ap.add_argument("mode", choices=["live", "world", "sectors", "sweep", "history-check", "rebuild", "coverage", "evaluate-matching", "impact"])
    ap.add_argument("--force", action="store_true", help="collect even if a run finished less than 100 minutes ago")
    ap.add_argument("--requests", type=int, default=1)
    a = ap.parse_args()
    if a.mode == "evaluate-matching":
        out = evaluate_matching()
    else:
        from src.core.config import get_settings
        from src.core.db import get_db
        from src.news import live, store
        from src.news.providers import get_provider
        db = get_db()
        if a.mode == "live":
            out = run_live(db, a.force)
        elif a.mode == "world":
            out = run_world(db, a.force)
        elif a.mode == "sectors":
            from src.news import sector_impact, sectors
            out = {"sectors": sectors.update(db, a.force), "sectorDays": sector_impact.build(db)}
        elif a.mode == "sweep":
            out = run_live(db, True, search_only=max(1, a.requests))
        elif a.mode == "history-check":
            out = live.history_check(db, get_provider(get_settings().news_provider))
        elif a.mode == "rebuild":
            from datetime import datetime, timedelta, timezone

            from src.news.providers import gdelt_provider, marketaux
            arts, recent = marketaux.saved_articles() + gdelt_provider.saved_articles(), datetime.now(timezone.utc) - timedelta(days=7)
            out = {m: store.ingest(db, [x for x in arts if (x.published_at >= recent) == (m == "live")], m) for m in ("live", "backfill")}
            out |= {"rematch": store.rematch(db), **process(db)}
        elif a.mode == "coverage":
            out = live.coverage(db) | {"feed": live.feed_coverage(db, get_settings().news_provider)}
        else:
            from src.news import impact
            out = impact.run(True)
    log.info("done: %s", json.dumps(out, default=str, ensure_ascii=False)[:6000])


if __name__ == "__main__":
    main()
