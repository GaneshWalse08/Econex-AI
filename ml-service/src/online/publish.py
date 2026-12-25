"""Fills the online database from the local one. Run on the computer that holds the data:

  python -m src.online.publish data                  # market, ESG and news data  →  database `econex_live`
  python -m src.online.publish models [--set jobs]   # model files (src/online/store.py)

Only the collections named here are copied. Accounts, sessions, portfolios, watch lists, investor answers and chats never are,
and a new collection stays private until someone adds it.

News: Finnhub's and Marketaux's terms do not allow showing their data on a public site, so only headlines that GDELT found
itself are copied, with GDELT's own title and link. All news tables are then rebuilt from those.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys

from src.core import db as dbm
from src.core.config import get_settings
from src.ml.common import artifacts_dir, now

log = logging.getLogger("online.publish")
TARGET = "econex_live"
COPY = ["companies", "stocks", "marketsnapshots", "financialfundamentals", "datasourcemetadata", "esgmetrics", "esgscores", "esgreports",
        "esgdataquality", "esgmethodcomparisons", "esgpredictions", "greenwashinganalyses", "modelevaluations", "modelchecks",
        "recommendationfeatures", "reportpassages"]
PRIVATE = ["users", "sessions", "portfolios", "watchlists", "investorprofiles", "assistantchats", "assistantusages"]
NOT_SHOWN = ["datasetsources", "esgexternalfacts", "esgexternalflags", "newsusage", "newsfeedwindows"]  # research tables and other providers' counters
NEWS = ["newsitems", "newsarticles", "newsdaily", "newssectordaily", "newsruns", "newscursors"]
BATCH = 2000


def copy(src, dst, name: str) -> int:
    """Replaces one collection, with its indexes. Built next to the old one and swapped in, so the site never sees half of it."""
    tmp = dst[f"{name}_new"]
    tmp.drop()
    batch, n = [], 0
    for d in src[name].find({}).batch_size(BATCH):
        batch.append(d)
        if len(batch) == BATCH:
            tmp.insert_many(batch, ordered=False)
            n, batch = n + len(batch), []
    if batch:
        tmp.insert_many(batch, ordered=False)
        n += len(batch)
    if not n:
        return 0
    for key, ix in src[name].index_information().items():
        if key != "_id_":
            tmp.create_index(ix["key"], name=key, **{k: v for k, v in ix.items() if k in ("unique", "expireAfterSeconds", "sparse")})
    tmp.rename(name, dropTarget=True)
    return n


def copy_prices(src, dst) -> int:
    """Time-series collections cannot be renamed, so prices are added per company: the days the online copy does not have."""
    from concurrent.futures import ThreadPoolExecutor
    dbm.ensure_collections(dst)
    col, to = src[dbm.HISTORICAL_PRICES], dst[dbm.HISTORICAL_PRICES]

    def one(sym: str) -> int:
        have = {d["date"] for d in to.find({"meta.symbol": sym}, {"_id": 0, "date": 1})}
        rows = [r for r in col.find({"meta.symbol": sym}, {"_id": 0}) if r["date"] not in have]
        if rows:
            to.insert_many(rows, ordered=False)
        return len(rows)

    with ThreadPoolExecutor(6) as pool:
        return sum(pool.map(one, sorted(col.distinct("meta.symbol"))))


def gdelt_only(item: dict) -> dict | None:
    """The article as GDELT alone saw it, or None. Text, tags and times of other providers are dropped."""
    s = next((x for x in item["sightings"] if x["provider"] == "gdelt"), None)
    if s is None:
        return None
    if item["provider"] == "gdelt" and len(item["sightings"]) == 1:
        return item
    from src.news import store
    from src.news.providers.base import Article
    a = Article(provider="gdelt", provider_id=s.get("providerId"), title=s["title"], url=s["url"], domain=store.canonical_url(s["url"]).split("/")[0],
                published_at=store._utc(s["publishedAt"]), timestamp_kind=s["timestampKind"])
    return store.to_item(a, item["mode"], item["collectedAt"])


def copy_news(src, dst) -> dict:
    """Headlines, then everything that is counted from them. Moods are kept where the headline is the same."""
    from src.news import store
    items = {i["_id"]: i for i in map(gdelt_only, src["newsitems"].find({})) if i}
    have = set(dst["newsitems"].distinct("_id"))
    new = [i for k, i in items.items() if k not in have]
    keys = ("sentiment", "pNegative", "pNeutral", "pPositive", "sentimentScore", "sentimentModel", "sentimentVersion")
    moods = {(d["articleId"], d["symbol"], d["title"]): {k: d.get(k) for k in keys}
             for d in src["newsarticles"].find({"relation": "about", "sentiment": {"$ne": None}})}
    links = []
    for i in new:
        rows, i["unverifiedTags"] = store.links_for(i)
        links += [{**r, **(moods.get((r["articleId"], r["symbol"], r["title"]), {}) if r["relation"] == "about" else {})} for r in rows]
    store.ensure_indexes(dst)
    if links:
        dst["newsarticles"].delete_many({"articleId": {"$in": [i["_id"] for i in new]}})  # left over from a run that was stopped
        dst["newsarticles"].insert_many(links, ordered=False)
    if new:
        dst["newsitems"].insert_many(new, ordered=False)
    for name, q in (("newsruns", {"kind": "gdelt"}), ("newscursors", {"_id": "gdelt:gal"})):
        if dst[name].find_one(q) is None:
            rows = list(src[name].find(q))
            if rows:
                dst[name].insert_many(rows)
    return {"headlines": len(items), "added": len(new)}


def copy_registry(dst, root=None) -> int:
    """The list of trained models (artifacts/registry.json) for the website's System status page."""
    path = (root or artifacts_dir()) / "registry.json"
    models = json.loads(path.read_text(encoding="utf-8"))["models"] if path.exists() else []
    if models:
        dst["sitestatus"].replace_one({"_id": "registry"}, {"_id": "registry", "models": models, "at": now()}, upsert=True)
    return len(models)


def unknown(src) -> list[str]:
    """Collections nobody has decided about: reported, not copied."""
    known = {*COPY, *PRIVATE, *NOT_SHOWN, *NEWS, dbm.HISTORICAL_PRICES}
    return sorted(c for c in src.list_collection_names() if c not in known and not c.startswith("system."))


def publish(src, dst) -> dict:
    if src.name == dst.name and src.client is dst.client:
        raise ValueError("the online database must be another one than the local one")
    out = {name: copy(src, dst, name) for name in COPY}
    out["prices"] = copy_prices(src, dst)
    out["news"] = copy_news(src, dst)
    out["notDecided"] = unknown(src)
    out["registry"] = copy_registry(dst)
    dst["sitestatus"].replace_one({"_id": "published"}, {"_id": "published", "at": now()}, upsert=True)
    return out


def target():
    return dbm.get_client()[TARGET]


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("what", choices=["data", "models"])
    p.add_argument("--set", choices=["web", "jobs"], default="web")
    a = p.parse_args()
    get_settings()
    if a.what == "models":
        from src.online import store
        out = store.push(target(), a.set, artifacts_dir())
    else:
        out = publish(dbm.get_db(), target())
        log.info("now run the jobs once on the online database: python -m src.online.jobs news && python -m src.online.jobs after")
    log.info("done: %s", json.dumps(out, default=str))


if __name__ == "__main__":
    main()
