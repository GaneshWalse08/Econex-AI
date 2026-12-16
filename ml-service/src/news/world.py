"""World business news from Finnhub: one run reads the four lists and keeps only what is newer than the last run.

newscursors holds the newest article id per list. It moves only after the articles are stored, so a crash repeats
articles (removed as duplicates) and never loses them. Runs are recorded in newsruns as kind "world".
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from src.news import store
from src.news.providers.base import ProviderError
from src.news.providers.finnhub import CATEGORIES

log = logging.getLogger("news.world")
MIN_GAP = timedelta(minutes=20)


def collect(db, provider, force: bool = False) -> dict:
    at = datetime.now(timezone.utc)
    last = db["newsruns"].find_one({"kind": "world", "status": "completed"}, sort=[("startedAt", -1)])
    if last and not force and at - store._utc(last["startedAt"]) < MIN_GAP:
        return {"status": "skipped", "reason": "collected recently"}
    run = {"kind": "world", "provider": provider.name, "startedAt": at, "status": "completed", "error": None, "new": 0, "received": 0, "duplicates": 0}
    for cat in CATEGORIES:
        key = f"{provider.name}:{cat}"
        cur = db["newscursors"].find_one({"_id": key}) or {"minId": 0}
        try:
            page, top = provider.news(cat, cur["minId"])
        except ProviderError as e:
            run.update(status="failed", error=str(e))
            log.error("%s", e)
            break
        for mode in ("live", "backfill"):
            s = store.ingest(db, [a for a in page.articles if (a.published_at >= at - timedelta(days=7)) == (mode == "live")], mode)
            for k in ("received", "new", "duplicates"):
                run[k] += s[k]
        db["newscursors"].replace_one({"_id": key}, {"_id": key, "minId": max(top, cur["minId"]), "at": at}, upsert=True)
    run.update(finishedAt=datetime.now(timezone.utc), requests=provider.sent)
    db["newsruns"].insert_one(dict(run))
    return run
