"""Feed-first collection within the provider's daily allowance, plus the history check and backfill estimate.

Feed. The India-wide feed is read in fixed time windows (collection newsfeedwindows). A window's end never moves, so its
pages stay in place and nextPage is an exact checkpoint: a run that runs out of requests leaves the window open and a
later run continues at the next page. Each new window starts where the previous one ended, so no period is skipped and
nothing is asked for twice. Newest window first, then older unfinished ones; after 7 days an unfinished window is
given up and counted as missed.

Requests. Today's remaining requests, minus one kept for a retry, are shared over the runs still to come today. A quiet
run leaves more for the later ones. Name searches run only in the day's last run, and only if the feed is complete.
They look BEFORE the first window, because anything later is already in the feed.

Every article, from either route, is matched against all companies by src.news.matching. Every run is recorded in newsruns.
"""
from __future__ import annotations

import logging
import math
from datetime import datetime, timedelta, timezone

from src.news import store
from src.news.aliases import NAMES, SEARCH_EXTRA
from src.news.providers.base import Page, ProviderError, QuotaExhausted

log = logging.getLogger("news.live")
RUNS, SWEEP, WINDOWS = "newsruns", "newssweep", "newsfeedwindows"
MIN_GAP = timedelta(minutes=100)    # two schedulers or a restart must not run twice in a row
SLOTS_UTC = [(h, 40) for h in range(1, 16, 2)]  # 07:10 … 21:10 IST, as in backend/src/jobs/marketJobs.js
SPARE = 1                            # left for a retry: 24 of 25 requests are planned
SETTLE = timedelta(minutes=15)       # the provider may list an article a few minutes after its publication time
GIVE_UP = timedelta(days=7)
BATCH = 10                           # companies per name search


def now() -> datetime:
    return datetime.now(timezone.utc)


def runs_left(at: datetime) -> int:
    """This run plus the scheduled ones that can still follow before the allowance resets at 00:00 UTC."""
    return 1 + sum(at.replace(hour=h, minute=m, second=0, microsecond=0) > at + MIN_GAP - timedelta(minutes=1) for h, m in SLOTS_UTC)


def run_budget(provider, at: datetime) -> int:
    left = provider.remaining()
    return 3 if left is None else math.ceil(max(0, left - SPARE) / runs_left(at))


# ---------------------------------------------------------------- feed
def open_windows(db, name: str, at: datetime) -> list[dict]:
    """Adds the window since the last one, gives up on windows older than 7 days, returns the open ones, newest first."""
    col = db[WINDOWS]
    end = (at - SETTLE).replace(microsecond=0)
    top = col.find_one({"provider": name}, sort=[("to", -1)])
    start = store._utc(top["to"]) if top else end - timedelta(days=1)

    def add(a, b, status):
        col.insert_one({"_id": f"{name}:{b:%Y-%m-%dT%H:%M:%S}", "provider": name, "from": a, "to": b, "nextPage": 1,
                        "found": None, "received": 0, "status": status})
    if end - start > GIVE_UP:  # switched off for longer than a week
        add(start, end - GIVE_UP, "given_up")
        start = end - GIVE_UP
    if end > start:
        add(start, end, "open")
    col.update_many({"provider": name, "status": "open", "to": {"$lt": at - GIVE_UP}}, {"$set": {"status": "given_up"}})
    return list(col.find({"provider": name, "status": "open"}).sort("to", -1))


def read_feed(db, provider, windows: list[dict], may_spend, keep) -> bool:
    """Reads pages until the windows are complete (True) or the run's requests are spent (False)."""
    for w in windows:
        while w["status"] == "open":
            if not may_spend():
                return False
            # one second earlier, because "published after" may exclude the exact second
            page = provider.latest(page=w["nextPage"], after=store._utc(w["from"]) - timedelta(seconds=1), before=store._utc(w["to"]))
            keep(page)  # stored first, then the checkpoint moves: a crash in between repeats a page, never loses one
            got = len(page.articles) + page.skipped
            w["received"] += got
            w["nextPage"] += 1
            w["found"] = page.found if page.found is not None else w["found"]
            if not got or (w["found"] is not None and w["received"] >= w["found"]):
                w["status"] = "done"
            db[WINDOWS].replace_one({"_id": w["_id"]}, w)
    return True


# ---------------------------------------------------------------- name searches (leftover requests only)
def search_names(symbol: str) -> list[str]:
    """Names that make a useful text search: full names, or the "Ltd" form when the company only has a short name."""
    long_ = [n for n in NAMES[symbol] if len(n) >= 5]
    return (long_ or SEARCH_EXTRA.get(symbol) or NAMES[symbol])[:2]


def target_symbols(db) -> list[str]:
    """The companies with an ESG profile (115); all 146 if none is loaded."""
    esg = set(db["esgmetrics"].distinct("symbol")) & set(NAMES)
    return sorted(esg) or sorted(NAMES)


def next_batch(db, symbols: list[str], size: int = BATCH) -> list[str]:
    """Longest without company news first. A search also counts as attention, so a company that never makes the news
    does not block the queue for the others."""
    first = datetime(1970, 1, 1, tzinfo=timezone.utc)
    news = {r["_id"]: store._utc(r["at"]) for r in db["newsarticles"].aggregate(
        [{"$match": {"relation": "about"}}, {"$group": {"_id": "$symbol", "at": {"$max": "$seenAt"}}}])}
    done = {d["_id"]: d for d in db[SWEEP].find({})}
    waiting = [s for s in symbols if not done.get(s, {}).get("finished")]
    return sorted(waiting, key=lambda s: (max(news.get(s, first), store._utc(done[s]["at"]) if s in done else first), s))[:size]


def search_companies(db, provider, symbols: list[str], may_spend, keep) -> list[dict]:
    """Walks back in time from the start of the feed, so a repeated search brings older articles, not the same ones."""
    rows = []
    first = db[WINDOWS].find_one({"provider": provider.name}, sort=[("from", 1)])
    start = store._utc(first["from"]) if first else now()
    while may_spend():
        batch = next_batch(db, symbols)
        if not batch:
            break
        state = {d["_id"]: d for d in db[SWEEP].find({"_id": {"$in": batch}})}
        reached = {s: store._utc(state[s]["before"]) if state.get(s, {}).get("before") else start for s in batch}
        page = provider.search([n for s in batch for n in search_names(s)], before=max(reached.values()))
        keep(page)
        got = len(page.articles) + page.skipped
        oldest = min((a.published_at for a in page.articles), default=None)
        finished = not got or (page.found is not None and got >= page.found)
        for s in batch:
            db[SWEEP].replace_one({"_id": s}, {"_id": s, "at": now(), "before": min(reached[s], oldest or reached[s]), "finished": finished}, upsert=True)
        rows.append({"symbols": batch, "returned": len(page.articles), "found": page.found})
    return rows


# ---------------------------------------------------------------- one run
def collect(db, provider, force: bool = False, search_only: int = 0) -> dict:
    """search_only: spend up to this many requests on name searches and leave the feed alone (manual use)."""
    last = db[RUNS].find_one({"kind": "live"}, sort=[("startedAt", -1)])
    if last and not force and now() - store._utc(last["startedAt"]) < MIN_GAP:
        return {"status": "skipped", "reason": "collected recently", "lastRun": store._utc(last["startedAt"])}
    at, sent = now(), provider.sent
    budget = search_only or run_budget(provider, at)
    run = {"kind": "search" if search_only else "live", "provider": provider.name, "startedAt": at, "status": "completed", "error": None,
           "caughtUp": False, "budget": budget, "skippedItems": 0, "searches": [], "stored": {}}

    def may_spend() -> bool:
        return provider.sent - sent < budget

    def keep(page: Page) -> None:
        run["skippedItems"] += page.skipped
        for mode in ("live", "backfill"):  # older than a week: labelled historical
            stats = store.ingest(db, [a for a in page.articles if (a.published_at >= at - GIVE_UP) == (mode == "live")], mode)
            into = run["stored"].setdefault(mode, {})
            for k, v in stats.items():
                into[k] = into.get(k, 0) + v

    try:
        if not search_only:
            windows = open_windows(db, provider.name, at)
            if not budget:
                raise QuotaExhausted("today's request allowance is used up; it resets at 00:00 UTC (05:30 IST)")
            run["caughtUp"] = read_feed(db, provider, windows, may_spend, keep)
        if search_only or (run["caughtUp"] and runs_left(at) == 1):
            run["searches"] = search_companies(db, provider, target_symbols(db), may_spend, keep)
    except QuotaExhausted as e:
        run.update(status="quota_exhausted", error=str(e))
        log.warning("%s", e)
    except ProviderError as e:
        run.update(status="failed", error=str(e))
        log.error("news collection failed: %s", e)
    run.update(finishedAt=now(), requests=provider.sent - sent, requestsLeft=provider.remaining())
    db[RUNS].insert_one(dict(run))
    log.info("news run: %s", {k: run[k] for k in ("status", "caughtUp", "budget", "requests", "stored", "requestsLeft")})
    return run


def history_check(db, provider, months: int = 12) -> dict:
    """How many Indian articles the provider holds for each past month: one request a month. Resumable: months already
    checked are not asked again. From this: how many requests a full backfill needs on each plan."""
    start = now().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    out, error = [], None
    for _ in range(months):
        end, start = start, (start - timedelta(days=1)).replace(day=1)
        key = f"{provider.name}:{start:%Y-%m}"
        row = db["newshistorycheck"].find_one({"_id": key})
        if not row:
            try:
                page = provider.latest(after=start, before=end, purpose="history")
            except ProviderError as e:
                error = str(e)
                break
            store.ingest(db, page.articles, "backfill")
            row = {"_id": key, "month": f"{start:%Y-%m}", "found": page.found, "sampleInMonth": bool(page.articles) and all(
                start <= a.published_at <= end for a in page.articles), "checkedAt": now()}
            db["newshistorycheck"].insert_one(row)
        out.append({k: row[k] for k in ("month", "found", "sampleInMonth")})
    total = sum(r["found"] or 0 for r in out)
    need = {plan: {"requests": math.ceil(total / per), "days": math.ceil(total / per / day)} for plan, per, day in
            (("free", 3, 25), ("basic", 20, 2500), ("standard", 50, 10000))}
    return {"months": out, "checked": len(out), "articles": total, "estimate": need, "error": error}


def feed_coverage(db, name: str, days: int = 7) -> dict:
    """Of the articles the provider listed in the feed over the last days, how many ECONEX received."""
    ws = list(db[WINDOWS].find({"provider": name, "to": {"$gte": now() - timedelta(days=days)}}))
    asked = [w for w in ws if w["found"] is not None]
    found, got = sum(w["found"] for w in asked), sum(min(w["received"], w["found"]) for w in asked)
    return {"listed": found, "received": got, "share": round(got / found, 3) if found else None,
            "openWindows": sum(w["status"] == "open" for w in ws), "notAsked": len(ws) - len(asked)}


def coverage(db, days: int = 30) -> dict:
    """News of the last 30 days for each of the 115 ESG companies. A company without news is listed, never filled in."""
    syms = target_symbols(db)
    rows = {r["_id"]: r for r in db["newsarticles"].aggregate([
        {"$match": {"symbol": {"$in": syms}, "seenAt": {"$gte": now() - timedelta(days=days)}}},
        {"$group": {"_id": "$symbol", "about": {"$sum": {"$cond": [{"$eq": ["$relation", "about"]}, 1, 0]}}}}])}
    return {"companies": len(syms), "days": days, "articles": db["newsitems"].count_documents({}),
            "withAbout": sorted(s for s in syms if rows.get(s, {}).get("about")),
            "onlyMentioned": sorted(s for s in syms if s in rows and not rows[s]["about"]), "none": sorted(s for s in syms if s not in rows)}
