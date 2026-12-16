"""Company headlines from the GDELT Article List (GAL): live, every hour, and past months for the Module 7 test.

  python -m src.news.gal collect --from 2026-06-01 --to 2026-12-15   # resumable, one file per day
  python -m src.news.gal build                                       # match, deduplicate, score → history_scored.parquet

Why this and not GDELT's search API: the API refuses larger use and its reply points to these bulk files. They are free for any
use with a citation (https://www.gdeltproject.org/about.html). One file holds every article GDELT saw in a minute, worldwide.

Live: `live(db)` runs with the hourly world-news job. newscursors holds the last minute read; a gap of up to a day is caught up.

  * Files are read in memory and dropped. Kept: English headlines that name one of our companies, from an Indian site or
    naming India. No article text is fetched. Past months are research data: they stay in local files and are not shown on the news pages.
  * Time = when GDELT first SAW the article (the file's own UTC time), never earlier than publication. The "date" field is not
    used as the time, because some sites write Indian time and call it UTC. It is used to drop old articles found again.
  * A day is saved only if every request got a clear answer, so a missing day is visible and is fetched again.
"""
from __future__ import annotations

import argparse
import gzip
import http.client
import json
import logging
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

import pandas as pd

from src.core.config import SERVICE_ROOT
from src.news import matching, store
from src.news.aliases import NAMES, title_mentions
from src.news.providers.base import Article
from src.news.sectors import INDIA

log = logging.getLogger("news.gal")
HOST = "data.gdeltproject.org"
UA = "research-data-client/1.0"
RAW = SERVICE_ROOT / "data" / "raw" / "news" / "gal"
PROCESSED = SERVICE_ROOT / "data" / "processed" / "news"
MINUTES = [q + m for q in (0, 15, 30, 45) for m in (1, 2, 3)]  # files appear only in the minutes after each quarter hour
WORKERS = 4
OLD = timedelta(hours=48)
INDIAN_SITES = {"indiatimes.com", "moneycontrol.com", "livemint.com", "business-standard.com", "thehindubusinessline.com", "thehindu.com",
                "financialexpress.com", "ndtv.com", "ndtvprofit.com", "cnbctv18.com", "zeebiz.com", "indianexpress.com", "hindustantimes.com",
                "news18.com", "firstpost.com", "outlookbusiness.com", "outlookindia.com", "businesstoday.in", "indiatoday.in", "goodreturns.in",
                "upstox.com", "5paisa.com", "deccanherald.com", "deccanchronicle.com", "telegraphindia.com", "tribuneindia.com", "aninews.in",
                "ptinews.com", "ianslive.in", "equitybulls.com", "capitalmarket.com", "scanx.trade", "etnownews.com", "timesnownews.com",
                "dnaindia.com", "newindianexpress.com", "thestatesman.com", "freepressjournal.in", "devdiscourse.com", "inc42.com", "yourstory.com",
                "medianama.com", "autocarpro.in", "rediff.com", "oneindia.com", "wionews.com", "zeenews.com", "abplive.com", "jagran.com"}
# pages that are not news: live quote pages, share price tables, calculators
NOT_NEWS = re.compile(r"\bshare price,|\bstock price,|live (?:bse|nse)|\bbids? offers\b|\bquotes?\b.*\b(?:nse|bse)\b|\bprice target history\b|"
                      r"\b(?:share|stock) price today\b,|\bltd (?:share|stock) price\b|\bforum discussion\b|\bshare price (?:today )?live updates?\b|\boption chain\b|\bcompany (?:profile|overview|history)\b|\bbalance sheet of\b|"
                      r"^used .+\bbest price\b|\bprice,? (?:specs?,? )?images\b|\bprice,? mileage\b.*\breviews?\b|\blogin portal\b|\blatest news$", re.I)
LINK_DATE = re.compile(r"(?<!\d)(20\d\d)([/-]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?!\d)")
_local = threading.local()


def old_link(url: str, at: datetime) -> bool:
    """The link itself carries a date more than 48 hours before GDELT saw it (old pages are sometimes read again in bulk)."""
    m = LINK_DATE.search(url)
    try:
        return bool(m) and at - datetime(int(m[1]), int(m[3]), int(m[4]), tzinfo=timezone.utc) > timedelta(hours=72)  # the date is a whole day
    except ValueError:
        return False


def is_indian_site(domain: str) -> bool:
    d = (domain or "").lower()
    return d.endswith(".in") or any(d == s or d.endswith("." + s) for s in INDIAN_SITES)


def clean_title(title: str, outlet: str | None) -> str:
    """Drops the site name at the end ("… - Moneycontrol.com"); other dashes stay."""
    t = " ".join((title or "").replace("�", "'").split())
    m = re.search(r"\s*[-|–—]\s*([^-|–—]{2,40})$", t)
    if m:
        tail, key = m.group(1).strip().lower(), re.sub(r"\W", "", (outlet or "").lower())
        squeezed = re.sub(r"\W", "", tail)
        if tail.endswith((".com", ".in")) or (key and (squeezed in key or key in squeezed)) or tail in (
                "the economic times", "et auto", "mint", "reuters", "the hindu", "business standard", "moneycontrol", "ndtv profit", "cnbc tv18"):
            t = t[:m.start()].rstrip()
    return t


def keep(row: dict, seen: datetime) -> dict | None:
    """One line of a file → the few fields we need, or None."""
    if row.get("lang") != "en" or not row.get("title") or not str(row.get("url") or "").startswith("http"):
        return None
    title = clean_title(row["title"], row.get("outletName"))
    if len(title) < 15 or NOT_NEWS.search(row["title"]):
        return None
    if not (is_indian_site(row.get("domain")) or INDIA.search(f"{title} {row.get('desc') or ''}")):
        return None
    if not any(title_mentions(s, title) for s in NAMES):
        return None
    try:
        said = datetime.fromisoformat(str(row.get("date")).replace("Z", "+00:00"))
        said = said if said.tzinfo else said.replace(tzinfo=timezone.utc)
        if seen - said > OLD:
            return None  # an old article found again is not news
    except ValueError:
        pass
    return {"title": title, "url": row["url"], "domain": row.get("domain"), "seenAt": seen.isoformat(), "date": row.get("date"),
            "summary": " ".join(str(row.get("desc") or "").replace("\ufffd", "'").split())[:300] or None}


def fetch(t: datetime, tries: int = 4) -> bytes | None:
    """One file, or None if there is none for that minute. Raises after repeated failures."""
    path = f"/gdeltv3/gal/{t:%Y%m%d%H%M%S}.gal.json.gz"
    for n in range(tries):
        try:
            c = getattr(_local, "c", None)
            if c is None:
                c = _local.c = http.client.HTTPSConnection(HOST, timeout=60)
            c.request("GET", path, headers={"User-Agent": UA})
            r = c.getresponse()
            body = r.read()
            if r.status == 200:
                return body
            if r.status == 404:
                return None
            why, wait = f"HTTP {r.status}", 60 if r.status == 429 else 10
        except (OSError, http.client.HTTPException) as e:
            _local.c = None
            why, wait = type(e).__name__, 5
        if n < tries - 1:
            time.sleep(wait * (n + 1))
    raise RuntimeError(f"{path}: {why}")


def read_file(t: datetime) -> dict:
    body = fetch(t)
    if body is None:
        return {"files": 0, "bytes": 0, "articles": 0, "rows": []}
    rows, n = [], 0
    for line in gzip.decompress(body).decode("utf-8", "replace").splitlines():
        try:
            x = json.loads(line)
        except json.JSONDecodeError:
            continue
        n += 1
        if k := keep(x, t):
            rows.append(k)
    return {"files": 1, "bytes": len(body), "articles": n, "rows": rows}


def collect_day(day: date, pool: ThreadPoolExecutor) -> dict:
    start = datetime(day.year, day.month, day.day, tzinfo=timezone.utc)
    parts = list(pool.map(read_file, [start + timedelta(hours=h, minutes=m) for h in range(24) for m in MINUTES]))
    seen, rows = set(), []
    for r in (r for p in parts for r in p["rows"]):  # GDELT lists the same link many times
        if (k := store.canonical_url(r["url"])) not in seen:
            seen.add(k)
            rows.append(r)
    out = {"day": day.isoformat(), **{k: sum(p[k] for p in parts) for k in ("files", "bytes", "articles")}, "kept": len(rows)}
    RAW.mkdir(parents=True, exist_ok=True)
    tmp = RAW / f"{day}.tmp"
    tmp.write_text(json.dumps({**out, "rows": rows}, ensure_ascii=False), encoding="utf-8")
    tmp.replace(RAW / f"{day}.json")
    return out


def collect(first: date, last: date) -> dict:
    """Newest day first, so that a run stopped early still leaves an unbroken recent period."""
    last = min(last, datetime.now(timezone.utc).date() - timedelta(days=1))  # only finished days
    days = [last - timedelta(days=i) for i in range((last - first).days + 1)]
    total = {"days": 0, "bytes": 0, "kept": 0, "failed": []}
    with ThreadPoolExecutor(WORKERS) as pool:
        for d in days:
            if (RAW / f"{d}.json").exists():
                continue
            t = time.monotonic()
            try:
                r = collect_day(d, pool)
            except RuntimeError as e:
                log.error("%s not saved: %s", d, e)
                total["failed"].append(str(d))
                if len(total["failed"]) >= 3:
                    log.error("stopped after three failed days; run collect again later")
                    break
                continue
            total["days"] += 1
            total["bytes"] += r["bytes"]
            total["kept"] += r["kept"]
            log.info("%s: %d files, %.0f MB, %d articles, %d kept, %.0f s", d, r["files"], r["bytes"] / 1e6, r["articles"], r["kept"], time.monotonic() - t)
    return total


def to_article(r: dict) -> Article:
    return Article(provider="gdelt", provider_id=None, title=SECTION_TAIL.sub("", r["title"]), url=r["url"], domain=r["domain"],
                   published_at=datetime.fromisoformat(r["seenAt"]), timestamp_kind="first_seen", description=r.get("summary"))


CURSOR, CATCH_UP, SETTLE = "gdelt:gal", timedelta(hours=24), timedelta(minutes=5)


def live(db, at: datetime | None = None) -> dict:
    """Reads the files since the last run and stores the company headlines. The cursor moves only after storing."""
    at = at or datetime.now(timezone.utc)
    cur = db["newscursors"].find_one({"_id": CURSOR})
    start = max(store._utc(cur["at"]) + timedelta(minutes=1) if cur else at - CATCH_UP, at - CATCH_UP).replace(second=0, microsecond=0)
    end = (at - SETTLE).replace(second=0, microsecond=0)  # a file can arrive a little late
    run = {"kind": "gdelt", "provider": "gdelt", "startedAt": at, "from": start, "to": end, "status": "completed", "error": None,
           "files": 0, "received": 0, "new": 0, "duplicates": 0}
    times = [t for i in range(max(0, int((end - start).total_seconds() // 60) + 1)) if (t := start + timedelta(minutes=i)).minute in MINUTES]
    try:
        with ThreadPoolExecutor(WORKERS) as pool:
            parts = list(pool.map(read_file, times))
    except RuntimeError as e:
        run.update(status="failed", error=str(e))
        log.error("gdelt: %s", e)
    else:
        rows = {store.canonical_url(r["url"]): r for p in reversed(parts) for r in p["rows"]
                if not old_link(r["url"], datetime.fromisoformat(r["seenAt"]))}  # the earliest sighting of a link wins
        s = store.ingest(db, [to_article(r) for r in rows.values()], "live")
        run.update(files=sum(p["files"] for p in parts), **{k: s[k] for k in ("received", "new", "duplicates")})
        if times:
            db["newscursors"].replace_one({"_id": CURSOR}, {"_id": CURSOR, "at": end}, upsert=True)
    run["finishedAt"] = datetime.now(timezone.utc)
    db["newsruns"].insert_one(dict(run))
    return run


SECTION_TAIL = re.compile(r"\s*\|\s*(?:Company|Stock M\w*|Stock Market News|Markets?|Industry|Economy|Mint|Today News|Business News|News)\b.*$")


def build() -> dict:
    """Saved days → one row per (company, story), only headlines ABOUT the company, with the Module 6 mood."""
    files = sorted(RAW.glob("*.json"))
    raw = [r for f in files for r in json.loads(f.read_text(encoding="utf-8"))["rows"]]
    raw.sort(key=lambda r: r["seenAt"])
    rows, recent, dup, again, old = [], {}, 0, 0, 0
    seen = set()
    for r in raw:
        if NOT_NEWS.search(r["title"]):  # rules added after a day was collected still apply
            continue
        at, r["title"] = datetime.fromisoformat(r["seenAt"]), SECTION_TAIL.sub("", r["title"])
        if old_link(r["url"], at):
            old += 1
            continue
        a = Article(provider="gdelt", provider_id=None, title=r["title"], url=r["url"], domain=r["domain"], published_at=at, timestamp_kind="first_seen")
        links = [x for x in matching.match(a) if x["relation"] == "about"]
        if not links:
            continue
        key, group = store.title_key(r["title"]), tuple(sorted(x["symbol"] for x in links))
        # GDELT can see one page again weeks later: a link, or the exact same headline, counts once, at its first sighting
        marks = {store.canonical_url(r["url"]), (key, group)}
        if marks & seen:
            again += 1
            continue
        seen |= marks
        # the same story within 48 hours: first sighting only. Same companies is part of the rule, so only those are compared.
        near = [(k, t) for k, t in recent.get(group, []) if at - t <= store.WINDOW]
        if any(store.same_story(key, k) for k, _ in near):
            dup += 1
            recent[group] = near
            continue
        recent[group] = [*near, (key, at)]
        rows += [{"symbol": x["symbol"], "title": r["title"], "url": r["url"], "domain": r["domain"], "seenAt": at, "matchedName": x["matchedName"],
                  "relation": "about", "source": "gdelt"} for x in links]
    df = pd.DataFrame(rows)
    df["seenAt"] = pd.to_datetime(df["seenAt"], utc=True)
    from src.news.sentiment import LABEL_NAMES, load_selected
    name, model, aware = load_selected()
    prob = model.predict_proba(df["title"].tolist(), df["matchedName"].tolist() if aware else None)
    df["sentiment"] = [LABEL_NAMES[i] for i in prob.argmax(1)]
    df["sentimentScore"] = prob[:, 2] - prob[:, 0]
    df["sentimentModel"] = name
    PROCESSED.mkdir(parents=True, exist_ok=True)
    df.to_parquet(PROCESSED / "history_scored.parquet", index=False)
    (PROCESSED / "history_days.json").write_text(json.dumps([f.stem for f in files]), encoding="utf-8")
    return {"days": len(files), "raw": len(raw), "sameStory": dup, "seenAgain": again, "oldLink": old, "rows": len(df), "companies": int(df["symbol"].nunique()),
            "from": files[0].stem, "to": files[-1].stem, "labels": df["sentiment"].value_counts().to_dict()}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("cmd", choices=["collect", "build"])
    p.add_argument("--from", dest="first", type=date.fromisoformat)
    p.add_argument("--to", dest="last", type=date.fromisoformat, default=date.max)
    a = p.parse_args()
    if a.cmd == "collect" and not a.first:
        p.error("collect needs --from YYYY-MM-DD")
    log.info("done: %s", json.dumps(collect(a.first, a.last) if a.cmd == "collect" else build(), default=str))


if __name__ == "__main__":
    main()
