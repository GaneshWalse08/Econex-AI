"""Market data pipeline: Yahoo → validation/cleaning → MongoDB.

Jobs (each idempotent):
  sync_universe  config/universe.json → companies (upsert)
  history        daily bars → historicalprices (full rebuild or incremental append)
  quotes         latest quotes → stocks + a marketsnapshots document
  eod            quotes, then incremental history (completes today's bar after the close)
  profiles       company profile + Yahoo key statistics → companies / financialfundamentals

Corporate actions: Yahoo OHLC is split-adjusted retroactively and Adj Close is rescaled after
every dividend. When a NEW split or dividend appears for a symbol, only that symbol's history
is rebuilt. A monthly full rebuild (scheduled by the backend) is a safety net.

CLI:  python -m src.ingestion.market_pipeline [history --full | quotes | eod | profiles | bootstrap]
"""
import argparse
import logging
import time
from datetime import datetime, timedelta, timezone

import pandas as pd
from pymongo import UpdateOne
from pymongo.database import Database

from src.core import db as dbm
from src.core.config import get_settings
from src.ingestion import transforms, yahoo
from src.market.calendar import IST, now_ist
from src.market.universe import Universe, load_universe

log = logging.getLogger("market_pipeline")


def _record_source(db: Database, source: str, ok: bool, count: int, error: str | None = None, **extra) -> None:
    now = datetime.now(timezone.utc)
    update = {"$set": {"source": source, "provider": "yahoo", "licence": "Yahoo Finance terms: personal/research use",
                       "freshness": "DELAYED/EOD", "lastRunAt": now, "lastRecordCount": count, **extra}}
    if ok:
        update["$set"].update({"lastSuccessAt": now, "lastError": None})
    else:
        update["$set"]["lastError"] = error
    db[dbm.DATA_SOURCES].update_one({"source": source}, update, upsert=True)


def sync_universe(db: Database, uni: Universe) -> dict:
    now = datetime.now(timezone.utc)
    ops = [
        UpdateOne(
            {"symbol": s.symbol},
            {"$set": {"providerTicker": s.provider_ticker, "exchange": "NSE", "sector": s.sector, "country": "India",
                      "inUniverse": True, "universeVersion": uni.version, "updatedAt": now},
             "$setOnInsert": {"name": s.symbol, "createdAt": now}},
            upsert=True,
        )
        for s in uni.stocks
    ]
    db[dbm.COMPANIES].bulk_write(ops)
    # Companies removed from the config stay in the DB (history is valuable) but leave the universe.
    removed = db[dbm.COMPANIES].update_many(
        {"symbol": {"$nin": [s.symbol for s in uni.stocks]}, "inUniverse": True}, {"$set": {"inUniverse": False}}
    )
    return {"companies": len(ops), "removedFromUniverse": removed.modified_count}


def _latest_dates(db: Database) -> dict[str, datetime]:
    rows = db[dbm.HISTORICAL_PRICES].aggregate([{"$group": {"_id": "$meta.symbol", "last": {"$max": "$date"}}}])
    return {r["_id"]: r["last"].replace(tzinfo=None) for r in rows}


def run_history(db: Database, uni: Universe, full: bool = False, quotes: dict | None = None) -> dict:
    settings = get_settings()
    at = now_ist()
    dbm.ensure_collections(db)
    sync_universe(db, uni)
    latest = {} if full else _latest_dates(db)
    by_ticker = uni.by_ticker()
    actions = {c["symbol"]: c for c in db[dbm.COMPANIES].find({}, {"symbol": 1, "lastSplitDate": 1, "lastDividendDate": 1})}

    need_full = [i.provider_ticker for i in uni.all if full or i.symbol not in latest]
    incremental = [i.provider_ticker for i in uni.all if i.provider_ticker not in need_full]
    stats = {"fullReload": 0, "appended": 0, "patchedCloses": 0, "actionReloads": [], "failed": [], "bars": 0}

    frames: dict[str, pd.DataFrame] = {}
    if need_full:
        frames.update(yahoo.download_daily(need_full, settings.history_period))
    if incremental:
        recent = yahoo.download_daily(incremental, "1mo")
        # A newly detected split or dividend invalidates stored (adjusted) history → rebuild that symbol.
        reload = []
        for t, f in recent.items():
            inst = by_ticker[t]
            known = actions.get(inst.symbol, {})
            new_split = transforms.has_new_action(f, "splits", known.get("lastSplitDate"))
            new_div = transforms.has_new_action(f, "dividends", known.get("lastDividendDate"))
            if new_split or new_div:
                reload.append(t)
                stats["actionReloads"].append(inst.symbol)
        if reload:
            frames.update(yahoo.download_daily(reload, settings.history_period))
            need_full += reload
        frames.update({t: f for t, f in recent.items() if t not in reload})

    for inst in uni.all:
        t = inst.provider_ticker
        frame = frames.get(t)
        if frame is None or frame.empty:
            stats["failed"].append(inst.symbol)
            continue
        frame, patched = transforms.patch_missing_close(frame, (quotes or {}).get(t), at)
        stats["patchedCloses"] += len(patched)
        coll = db[dbm.HISTORICAL_PRICES]
        if t in need_full:
            coll.delete_many({"meta.symbol": inst.symbol})
            docs = transforms.bars_to_documents(inst.symbol, frame, yahoo.PROVIDER)
            stats["fullReload"] += 1
        else:
            last = latest[inst.symbol]
            # Replace previously patched bars if the provider now has an official close for them.
            fixed = frame[(frame.index <= last) & (frame["src"] == "chart")]
            stale = coll.find({"meta.symbol": inst.symbol, "src": "quote"}, {"date": 1})
            redo = [d["date"].replace(tzinfo=None) for d in stale if pd.Timestamp(d["date"].replace(tzinfo=None)) in fixed.index]
            if redo:
                coll.delete_many({"meta.symbol": inst.symbol, "date": {"$in": redo}})
            new = frame[(frame.index > last) | frame.index.isin(redo)]
            docs = transforms.bars_to_documents(inst.symbol, new, yahoo.PROVIDER)
            stats["appended"] += len(docs)
        if docs:
            coll.insert_many(docs, ordered=False)
            stats["bars"] += len(docs)
        if inst.kind == "stock" and t in need_full:
            # Remember the latest corporate actions so the next incremental run can detect new ones.
            update = {}
            for col, field in (("splits", "lastSplitDate"), ("dividends", "lastDividendDate")):
                events = frame.index[frame[col].fillna(0) != 0]
                if len(events):
                    update[field] = events.max().to_pydatetime()
            if update:
                db[dbm.COMPANIES].update_one({"symbol": inst.symbol}, {"$set": update})

    _record_source(db, "yahoo_daily_history", not stats["failed"] or stats["bars"] > 0, stats["bars"],
                   None if not stats["failed"] else f"no data: {', '.join(stats['failed'])}", failedSymbols=stats["failed"])
    return stats


def _prev_closes(db: Database, symbols: list[str]) -> dict[str, list[tuple[datetime, float]]]:
    since = datetime.now(timezone.utc) - timedelta(days=60)
    rows = db[dbm.HISTORICAL_PRICES].aggregate([
        {"$match": {"meta.symbol": {"$in": symbols}, "date": {"$gte": since}}},
        {"$sort": {"date": 1}},
        {"$group": {"_id": "$meta.symbol", "bars": {"$push": {"d": "$date", "c": "$close"}}}},
    ])
    return {r["_id"]: [(b["d"].replace(tzinfo=None), b["c"]) for b in r["bars"]] for r in rows}


def _prev_close_before(bars: list[tuple[datetime, float]], session_date) -> float | None:
    """Close of the last stored bar strictly before the quote's session date."""
    prior = [c for d, c in bars if d.date() < session_date]
    return prior[-1] if prior else None


def run_quotes(db: Database, uni: Universe) -> tuple[dict, dict]:
    settings = get_settings()
    at = now_ist()
    dbm.ensure_collections(db)
    quotes = yahoo.fetch_quotes([i.provider_ticker for i in uni.all], workers=settings.quote_workers)
    history = _prev_closes(db, [i.symbol for i in uni.all])
    names = {c["symbol"]: c.get("name") for c in db[dbm.COMPANIES].find({}, {"symbol": 1, "name": 1})}
    caps = {c["symbol"]: c["marketCap"] for c in db[dbm.COMPANIES].find({"marketCap": {"$ne": None}}, {"symbol": 1, "marketCap": 1})}

    stock_docs, index_docs, missing = [], [], []
    for inst in uni.all:
        q = quotes.get(inst.provider_ticker)
        if not q:
            missing.append(inst.symbol)
            continue
        session_date = q["quoteTime"].astimezone(IST).date()
        prev = _prev_close_before(history.get(inst.symbol, []), session_date)
        doc = transforms.build_quote_doc(inst, q, prev, at, names.get(inst.symbol) if inst.kind == "stock" else inst.name)
        if inst.kind == "stock":
            doc["marketCap"] = caps.get(inst.symbol)
        (stock_docs if inst.kind == "stock" else index_docs).append(doc)

    if stock_docs or index_docs:
        db[dbm.STOCKS].bulk_write([UpdateOne({"symbol": d["symbol"]}, {"$set": d}, upsert=True) for d in stock_docs + index_docs])

    spark_symbols = {d["symbol"] for d in stock_docs}
    sparklines = {s: [c for _, c in history.get(s, [])][-29:] for s in spark_symbols}
    for d in stock_docs:  # append today's price when it is a newer session than the last stored bar
        bars = history.get(d["symbol"], [])
        if bars and d["quoteTime"].astimezone(IST).date() > bars[-1][0].date():
            sparklines[d["symbol"]] = sparklines[d["symbol"]] + [d["last"]]
    nifty = pd.Series({dt: c for dt, c in history.get("^NSEI", [])}).sort_index() if history.get("^NSEI") else None
    snapshot = transforms.build_snapshot(stock_docs, index_docs, sparklines, caps, nifty, at, len(uni.stocks))
    snapshot["createdAt"] = datetime.now(timezone.utc)
    snapshot["missingSymbols"] = missing
    db[dbm.MARKET_SNAPSHOTS].insert_one(snapshot)

    _record_source(db, "yahoo_quotes", bool(stock_docs), len(stock_docs) + len(index_docs),
                   None if not missing else f"no quote: {', '.join(missing)}", failedSymbols=missing)
    stats = {"stocks": len(stock_docs), "indices": len(index_docs), "missing": missing,
             "freshness": snapshot["freshness"], "asOf": snapshot["asOf"].isoformat()}
    return stats, quotes


def run_eod(db: Database, uni: Universe) -> dict:
    quote_stats, quotes = run_quotes(db, uni)
    hist = run_history(db, uni, full=False, quotes=quotes)
    return {"quotes": quote_stats, "history": hist}


def run_profiles(db: Database, uni: Universe) -> dict:
    at = datetime.now(timezone.utc)
    profiles = yahoo.fetch_profiles([s.provider_ticker for s in uni.stocks])
    by_ticker = uni.by_ticker()
    company_ops, fund_ops = [], []
    for t, p in profiles.items():
        inst = by_ticker[t]
        company_ops.append(UpdateOne({"symbol": inst.symbol}, {"$set": {
            "name": p["name"], "industry": p["industry"], "yahooSector": p["yahooSector"],
            "description": p["description"], "website": p["website"], "currency": p["currency"],
            "marketCap": p["metrics"].get("marketCap"), "profileUpdatedAt": at}}))
        fund_ops.append(UpdateOne(
            {"symbol": inst.symbol, "source": "yahoo_key_statistics", "asOfDate": at.date().isoformat()},
            {"$set": {"metrics": p["metrics"], "asOf": at,
                      "note": "Yahoo Finance key statistics (provider aggregation, trailing basis). Verify against annual reports."}},
            upsert=True))
    if company_ops:
        db[dbm.COMPANIES].bulk_write(company_ops)
        db[dbm.STOCKS].bulk_write([UpdateOne({"symbol": by_ticker[t].symbol},
                                             {"$set": {"name": p["name"], "marketCap": p["metrics"].get("marketCap")}})
                                   for t, p in profiles.items()])
    if fund_ops:
        db[dbm.FUNDAMENTALS].bulk_write(fund_ops)
    missing = [s.symbol for s in uni.stocks if s.provider_ticker not in profiles]
    _record_source(db, "yahoo_profiles", bool(profiles), len(profiles),
                   None if not missing else f"no profile: {', '.join(missing)}", failedSymbols=missing)
    return {"profiles": len(profiles), "missing": missing}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description="ECONEX market data pipeline")
    parser.add_argument("job", choices=["history", "quotes", "eod", "profiles", "bootstrap"])
    parser.add_argument("--full", action="store_true", help="history: rebuild all symbols from scratch")
    args = parser.parse_args()

    settings = get_settings()
    uni = load_universe(settings.universe_path)
    db = dbm.get_db()
    t0 = time.time()
    if args.job == "history":
        result = run_history(db, uni, full=args.full)
    elif args.job == "quotes":
        result = run_quotes(db, uni)[0]
    elif args.job == "eod":
        result = run_eod(db, uni)
    elif args.job == "profiles":
        result = run_profiles(db, uni)
    else:  # bootstrap: everything needed for a fresh database, in dependency order
        result = {"history": run_history(db, uni, full=True), "profiles": run_profiles(db, uni)}
        result["eod"] = run_eod(db, uni)
    log.info("%s finished in %.1fs: %s", args.job, time.time() - t0, result)


if __name__ == "__main__":
    main()
