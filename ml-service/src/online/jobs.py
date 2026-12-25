"""The scheduled work of the online copy, run by GitHub Actions (.github/workflows/online-*.yml) with ECONEX_ROLE=jobs.

  python -m src.online.jobs market    # closing prices, then everything that is computed from them
  python -m src.online.jobs news      # GDELT headlines → company links → sentiment → sector tables
  python -m src.online.jobs weekly    # company profiles, annual statements, ESG scores
  python -m src.online.jobs monthly   # all price history again (splits and dividends change old prices)
  python -m src.online.jobs after     # only what is computed: stock features, ready-made portfolios, sector news table
  python -m src.online.jobs check     # the daily model check

Every job ends with exit code 1 if it failed, so GitHub sends an e-mail.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys

from src.core.db import get_db

log = logging.getLogger("online.jobs")


def after_prices(db) -> dict:
    from src.news import sector_impact
    from src.portfolio import stored
    from src.reco import features
    return {"features": features.build(db), "drafts": stored.refresh(db), "sectorDays": sector_impact.build(db)}


def news(db) -> dict:
    from src.ml.common import artifacts_dir
    from src.news import gal, pipeline
    from src.online import store
    if store.has_large():  # otherwise the small tested model reads the headlines (src.ml.common.small_models)
        store.pull(db, "jobs", artifacts_dir())
    run = gal.live(db)
    if run["status"] != "completed":
        raise RuntimeError(f"GDELT: {run['error']}")
    return {"gdelt": {k: run[k] for k in ("files", "received", "new", "duplicates")}, **pipeline.process(db)}


def check(db) -> dict:
    from src.ml.common import artifacts_dir
    from src.mlops import check as model_check
    from src.online import store
    for which in ("web", "jobs") if store.has_large() else ("web",):
        store.pull(db, which, artifacts_dir())
    out = model_check.summary(model_check.run(db, manifest=store.MANIFEST))
    if out["status"] == "problem":
        raise RuntimeError(f"model check: {out['attention']}")
    return out


def run(job: str, db) -> dict:
    from src.core.config import get_settings
    from src.market.universe import load_universe
    if job in ("market", "weekly", "monthly"):
        from src.ingestion import market_pipeline as market
        uni = load_universe(get_settings().universe_path)
        if job == "market":
            return {"market": market.run_eod(db, uni), **after_prices(db)}
        if job == "monthly":
            return {"history": market.run_history(db, uni, full=True), **after_prices(db)}
        from src.esg import pipeline as esg
        from src.fundamentals import pipeline as fundamentals
        return {"profiles": market.run_profiles(db, uni), "fundamentals": fundamentals.run_fundamentals(db, uni), "esg": esg.run_score(db, uni), **after_prices(db)}
    return {"news": news, "after": after_prices, "check": check}[job](db)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    for noisy in ("httpx", "huggingface_hub", "urllib3", "transformers"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("job", choices=["market", "news", "weekly", "monthly", "after", "check"])
    log.info("done: %s", json.dumps(run(p.parse_args().job, get_db()), default=str)[:4000])


if __name__ == "__main__":
    main()
