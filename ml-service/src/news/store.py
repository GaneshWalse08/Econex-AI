"""Deduplicate, match and store articles from any provider.

MongoDB
  newsitems     one document per distinct article, linked to a company or not: the provider's text, every place it was
                seen (provider, link, time) and provider tags we could not confirm. Enough to re-run the matching.
  newsarticles  one document per (company, article) link, with relation about | mentioned and the matching evidence.
Parquet         data/processed/news/articles.parquet holds ONLY "about" links: the input of FinBERT and Module 7.

Duplicates, within and across providers: the same link (ignoring tracking codes, www and amp), or the same headline
(or 85 % of the same words, the same numbers and the same companies) within 48 hours. The earliest publisher time is kept, and all sightings are recorded.
"""
from __future__ import annotations

import hashlib
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qsl, urlencode, urlsplit

import pandas as pd

from src.core.config import SERVICE_ROOT
from src.news import matching, sectors
from src.news.providers.base import Article

PROCESSED = SERVICE_ROOT / "data" / "processed" / "news"
WINDOW = timedelta(hours=48)
SIMILAR = 0.85
TRACKING = re.compile(r"^(utm_\w+|fbclid|gclid|ref|source|from|cmpid|mc_\w+)$", re.I)


def canonical_url(url: str) -> str:
    u = urlsplit(url.strip())
    host = re.sub(r"^(www|m|amp)\.", "", (u.hostname or "").lower())
    path = re.sub(r"/(amp|amp_articleshow)(?=/|$)", lambda m: "/articleshow" if "articleshow" in m.group(0) else "", u.path).rstrip("/")
    query = urlencode(sorted((k, v) for k, v in parse_qsl(u.query) if not TRACKING.match(k)))
    return f"{host}{path}{'?' + query if query else ''}"


def title_key(title: str) -> str:
    return " ".join(re.findall(r"\w+", title.lower()))


def same_story(a: str, b: str) -> bool:
    """Same headline or nearly. Differing numbers always mean different stories ("Q1 profit up 5%" vs "up 8%")."""
    if a == b:
        return True
    x, y = set(a.split()), set(b.split())
    if min(len(x), len(y)) < 6 or {w for w in x if any(c.isdigit() for c in w)} != {w for w in y if any(c.isdigit() for c in w)}:
        return False
    return len(x & y) / len(x | y) >= SIMILAR


def _utc(d: datetime) -> datetime:
    return d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d


def to_item(a: Article, mode: str, collected: datetime) -> dict:
    key = canonical_url(a.url)
    return {"_id": hashlib.sha1(key.encode()).hexdigest(), "urlKeys": [key], "titleKey": title_key(a.title),
            "title": a.title, "url": a.url, "domain": a.domain, "description": a.description, "snippet": a.snippet,
            "highlights": a.highlights, "providerTags": a.provider_tags, "publishedAt": a.published_at, "timestampKind": a.timestamp_kind,
            "provider": a.provider, "category": a.category, "mode": mode, "collectedAt": collected,
            "sightings": [{"provider": a.provider, "providerId": a.provider_id, "url": a.url, "title": a.title,
                           "publishedAt": a.published_at, "timestampKind": a.timestamp_kind}]}


def merge(old: dict, new: dict) -> bool:
    """Adds one more sighting of a known article; True if anything changed. A publisher's time beats a crawler's
    first-seen time; among equals the earliest wins."""
    s = new["sightings"][0]
    if any(x["provider"] == s["provider"] and x["url"] == s["url"] for x in old["sightings"]):
        return False
    old["sightings"].append(s)
    old["urlKeys"] = sorted(set(old["urlKeys"]) | set(new["urlKeys"]))
    rank = lambda d: (d["timestampKind"] != "published", _utc(d["publishedAt"]))  # noqa: E731
    if rank(new) < rank(old):
        for k in ("title", "titleKey", "url", "domain", "publishedAt", "timestampKind", "provider"):
            old[k] = new[k]
    for k in ("description", "snippet"):
        old[k] = old.get(k) or new.get(k)
    old["highlights"] = list(dict.fromkeys(old["highlights"] + new["highlights"]))
    old["providerTags"] = old["providerTags"] or new["providerTags"]
    return True


def _named(title: str) -> set[str]:
    return {s for s in matching.NAMES if matching.title_mentions(s, title)}


def find_duplicate(item: dict, known: list[dict]) -> dict | None:
    for k in known:
        if set(item["urlKeys"]) & set(k["urlKeys"]):
            return k
        if abs(_utc(k["publishedAt"]) - _utc(item["publishedAt"])) <= WINDOW and same_story(item["titleKey"], k["titleKey"]) \
                and (item["titleKey"] == k["titleKey"] or _named(item["title"]) == _named(k["title"])):
            return k  # "Mahindra & Mahindra shares rise…" and "Tech Mahindra shares rise…" are two stories
    return None


def as_article(item: dict) -> Article:
    return Article(provider=item["provider"], provider_id=None, title=item["title"], url=item["url"], domain=item["domain"],
                   published_at=_utc(item["publishedAt"]), timestamp_kind=item["timestampKind"], description=item.get("description"),
                   snippet=item.get("snippet"), highlights=item.get("highlights") or [], provider_tags=item.get("providerTags") or [])


def links_for(item: dict) -> tuple[list[dict], list[str]]:
    a = as_article(item)
    # World news: "Siemens" there is the German company, not the one listed in India. Linked only when the article names India.
    links = matching.match(a) if sectors.region(item) == "India" else []
    rows = [{**x, "articleId": item["_id"], "title": item["title"], "url": item["url"], "domain": item["domain"],
             "description": item.get("description"), "seenAt": _utc(item["publishedAt"]), "timestampKind": item["timestampKind"],
             "source": item["provider"], "providers": sorted({s["provider"] for s in item["sightings"]}), "mode": item["mode"],
             "collectedAt": item["collectedAt"]} for x in links]
    return rows, matching.unverified_tags(a, links)


def ensure_indexes(db) -> None:
    db["newsitems"].create_index([("publishedAt", -1)])
    db["newsitems"].create_index([("urlKeys", 1)])
    db["newsarticles"].create_index([("symbol", 1), ("seenAt", -1)])
    db["newsarticles"].create_index([("relation", 1), ("seenAt", -1)])
    db["newsarticles"].create_index([("symbol", 1), ("articleId", 1)], unique=True)


def write_links(db, item: dict) -> list[dict]:
    """Re-matches one article and replaces its links. Sentiment already stored is kept while the headline is unchanged."""
    rows, item["unverifiedTags"] = links_for(item)
    coll = db["newsarticles"]
    coll.delete_many({"articleId": item["_id"], "symbol": {"$nin": [r["symbol"] for r in rows]}})
    coll.delete_many({"articleId": item["_id"], "$or": [{"title": {"$ne": item["title"]}}, {"relation": "about", "symbol": {"$in": [
        r["symbol"] for r in rows if r["relation"] != "about"]}}]})
    for r in rows:
        coll.update_one({"articleId": r["articleId"], "symbol": r["symbol"]}, {"$set": r}, upsert=True)
    return rows


def ingest(db, articles: list[Article], mode: str) -> dict:
    """Stores articles and their company links. mode: "live" or "backfill" (historical)."""
    ensure_indexes(db)
    stats = {"received": len(articles), "new": 0, "duplicates": 0, "about": 0, "mentioned": 0, "noCompany": 0, "unverifiedTags": 0}
    if not articles:
        return stats
    items = [to_item(a, mode, datetime.now(timezone.utc)) for a in sorted(articles, key=lambda a: a.published_at)]
    lo, hi = items[0]["publishedAt"] - WINDOW, items[-1]["publishedAt"] + WINDOW
    known = list(db["newsitems"].find({"$or": [{"publishedAt": {"$gte": lo, "$lte": hi}},
                                               {"urlKeys": {"$in": [k for i in items for k in i["urlKeys"]]}}]}))
    for it in items:
        dup = find_duplicate(it, known)
        if dup is not None:
            stats["duplicates"] += 1
            if not merge(dup, it):
                continue
            it = dup
            rows = write_links(db, it)
        else:
            known.append(it)
            stats["new"] += 1
            rows = write_links(db, it)
            about = sum(r["relation"] == "about" for r in rows)
            stats["about"] += about
            stats["mentioned"] += len(rows) - about
            stats["noCompany"] += not rows
            stats["unverifiedTags"] += len(it["unverifiedTags"])
        db["newsitems"].replace_one({"_id": it["_id"]}, it, upsert=True)
    return stats


def rematch(db) -> dict:
    """Runs the current matching rules over every stored article (after a rule change)."""
    n = {"articles": 0, "about": 0, "mentioned": 0}
    for it in db["newsitems"].find({}):
        rows = write_links(db, it)
        db["newsitems"].update_one({"_id": it["_id"]}, {"$set": {"unverifiedTags": it["unverifiedTags"]}})
        n["articles"] += 1
        for r in rows:
            n[r["relation"]] += 1
    return n


def export_about(db) -> int:
    """articles.parquet = every verified "about" link. The only door into FinBERT and Module 7."""
    cols = ["symbol", "title", "url", "domain", "seenAt", "matchedName", "source", "mode", "articleId", "relation"]
    df = pd.DataFrame(list(db["newsarticles"].find({"relation": "about"}, {"_id": 0, **{c: 1 for c in cols}})), columns=cols)
    df["seenAt"] = pd.to_datetime(df["seenAt"], utc=True)
    df = df.sort_values(["seenAt", "symbol"]).reset_index(drop=True)
    df["day"] = df["seenAt"].dt.tz_convert("Asia/Kolkata").dt.date.astype(str)
    PROCESSED.mkdir(parents=True, exist_ok=True)
    df.to_parquet(PROCESSED / "articles.parquet", index=False)
    return len(df)
