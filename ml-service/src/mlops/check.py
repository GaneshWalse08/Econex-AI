"""The daily model check. Writes one document per day to `modelchecks` (kept 90 days), read by the Model Evaluation page.

  1. gate       every job: did its model beat a simple method in its stored test? (src/mlops/gate.py)
  2. versions   are the model files still the tested ones? (src/mlops/versions.py)
  3. inputs     do the models still see the kind of data they were tested on? (src/mlops/drift.py)
  4. freshness  is the data behind the pages up to date?
Each part is independent: one failing is reported as "could not check" and never hides the others.
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone

import numpy as np

from src.core.config import SERVICE_ROOT
from src.mlops import drift, gate, versions

log = logging.getLogger("mlops.check")
COLLECTION = "modelchecks"
VERSION = "mlops-v1.0"
KEEP_DAYS = 90
REFERENCE = SERVICE_ROOT / "config" / "drift_reference.json"
NEWS_DAYS, MARKET_DAYS = 30, 120
RECO_FEATURES = ("vol", "worstFall", "pe", "marketCap", "esgScore")
ESG_FEATURES = ("logRevenue", "logAssets", "logMarketCap", "fixedAssetShare", "capexIntensity")


def _day(v) -> datetime | None:
    if isinstance(v, str):
        v = datetime.fromisoformat(v)
    return v.replace(tzinfo=timezone.utc) if isinstance(v, datetime) and v.tzinfo is None else v


def sample(values, size: int = 400) -> dict:
    """At most `size` evenly spaced sorted values: enough for both comparisons, small enough to commit."""
    a = np.sort(np.array([v for v in values if v is not None and np.isfinite(v)], float))
    n = len(a)
    if n > size:
        a = a[np.linspace(0, len(a) - 1, size).round().astype(int)]
    return {"n": n, "values": [float(f"{v:.6g}") for v in a]}


# ---------------------------------------------------------------- inputs: now
def news_now(db, at: datetime) -> dict:
    rows = list(db["newsarticles"].find({"relation": "about", "sentiment": {"$ne": None}, "seenAt": {"$gte": at - timedelta(days=NEWS_DAYS)}},
                                        {"_id": 0, "title": 1, "sentiment": 1, "pNegative": 1, "pNeutral": 1, "pPositive": 1}))
    moods: dict[str, int] = {}
    for r in rows:
        moods[r["sentiment"]] = moods.get(r["sentiment"], 0) + 1
    probs = [[r.get(k) for k in ("pNegative", "pNeutral", "pPositive")] for r in rows]
    return {"moods": moods, "words": [len(str(r["title"]).split()) for r in rows], "sure": [max(p) for p in probs if None not in p]}


def market_returns(db) -> np.ndarray:
    from src.market.prices import load_prices
    px = load_prices(db, "^NSEI", since=datetime(2017, 12, 25, tzinfo=timezone.utc))
    return np.diff(np.log(px["close"].dropna().to_numpy())) if not px.empty else np.array([])


def reco_now(db) -> dict[str, list]:
    rows = list(db["recommendationfeatures"].find({}, {"_id": 0, **{k: 1 for k in RECO_FEATURES}}))
    return {k: [r.get(k) for r in rows] for k in RECO_FEATURES}


def inputs(db, at: datetime, ref: dict) -> list[dict]:
    """One entry per comparison: which model, what was compared, and the result."""
    out = []
    news = news_now(db, at)
    out.append({"job": "news_sentiment", "what": "moods", **drift.categories(ref["news"]["moods"], news["moods"])})
    out.append({"job": "news_sentiment", "what": "words", **drift.numbers(ref["news"]["words"], news["words"])})
    out.append({"job": "news_sentiment", "what": "sure", **drift.numbers(ref["news"]["sure"], news["sure"])})
    reco = reco_now(db)
    out += [{"job": "recommendation", "what": k, **drift.numbers(ref["reco"][k], reco[k])} for k in RECO_FEATURES]
    r = market_returns(db)
    out.append({"job": "portfolio", "what": "marketMoves", **drift.numbers(r[:-MARKET_DAYS], r[-MARKET_DAYS:]),
                **({"swingThen": float(r[:-MARKET_DAYS].std() * 252 ** 0.5), "swingNow": float(r[-MARKET_DAYS:].std() * 252 ** 0.5)} if len(r) > 2 * MARKET_DAYS else {})})
    out += [{"job": "energy", "what": k, **drift.numbers(ref["esg"]["learned"][k], ref["esg"]["estimated"][k]["values"])} for k in ESG_FEATURES]
    return out


# ---------------------------------------------------------------- freshness
def freshness(db, at: datetime) -> list[dict]:
    """status: fresh / late / none. The limits allow for weekends, a holiday and yearly filings."""
    def entry(key: str, when, limit_days: float, **extra) -> dict:
        when = _day(when)
        return {"key": key, "at": when, "limitDays": limit_days, "status": "none" if when is None else "fresh" if at - when <= timedelta(days=limit_days) else "late", **extra}

    price = db["historicalprices"].find_one({"meta.symbol": "^NSEI"}, {"_id": 0, "date": 1}, sort=[("date", -1)]) or {}
    news = db["newsruns"].find_one({"status": "completed"}, {"_id": 0, "startedAt": 1}, sort=[("startedAt", -1)]) or {}
    reco = db["recommendationfeatures"].find_one({}, {"_id": 0, "priceDate": 1}, sort=[("priceDate", -1)]) or {}
    funds = db["financialfundamentals"].find_one({"isLatest": True}, {"_id": 0, "asOf": 1}, sort=[("asOf", -1)]) or {}
    esg = db["esgscores"].find_one({"isLatest": True, "rated": True}, {"_id": 0, "periodEnd": 1}, sort=[("periodEnd", -1)]) or {}
    filed = db["esgscores"].count_documents({"isLatest": True, "rated": True})
    read = db["greenwashinganalyses"].count_documents({})
    return [entry("prices", price.get("date"), 5), entry("news", news.get("startedAt"), 2), entry("recommendations", reco.get("priceDate"), 5),
            entry("financials", funds.get("asOf"), 14), entry("esg", esg.get("periodEnd"), 550, companies=filed, reportsRead=read)]


# ---------------------------------------------------------------- the check
def attention(doc: dict) -> list[dict]:
    """What a person should do something about, most serious first. A changed input is not here: it is a limit of the model to
    keep in mind (see `similar`), and an alarm that is always on is no alarm."""
    out = [{"kind": "gate", "key": k} for k in gate.problems(doc["jobs"])]
    out += [{"kind": "files", "key": k} for k, f in (doc["files"].get("folders") or {}).items() if f["status"] == versions.CHANGED]
    out += [{"kind": "late", "key": f["key"]} for f in doc["freshness"] if f["status"] != "fresh"]
    return out + [{"kind": "unchecked", "key": k} for k in doc["errors"]]


def run(db, at: datetime | None = None, write: bool = True, reference=REFERENCE, manifest=versions.MANIFEST) -> dict:
    at = at or datetime.now(timezone.utc)
    doc: dict = {"version": VERSION, "checkedAt": at, "errors": {}}

    def part(name: str, make, empty):
        try:
            doc[name] = make()
        except Exception as exc:  # reported on the page, never swallowed
            log.exception("model check: %s failed", name)
            doc[name], doc["errors"][name] = empty, f"{type(exc).__name__}: {str(exc)[:200]}"

    ref = json.loads(reference.read_text(encoding="utf-8")) if reference.exists() else None
    part("jobs", lambda: gate.entries(list(db["modelevaluations"].find({}, {"_id": 0}))), [])
    part("files", lambda: versions.verify(manifest), {"recordedAt": None, "folders": {}})
    part("inputs", lambda: inputs(db, at, ref) if ref else [], [])
    part("freshness", lambda: freshness(db, at), [])
    doc["referenceAt"], doc["similar"] = (ref["recordedAt"], ref["similar"]) if ref else (None, {})
    doc["attention"] = attention(doc)
    doc["status"] = "problem" if any(a["kind"] in ("gate", "files") for a in doc["attention"]) else "look" if doc["attention"] else "ok"
    if write:
        day = at.astimezone(timezone(timedelta(hours=5, minutes=30))).date().isoformat()  # one per Indian day: a repeat replaces it
        db[COLLECTION].replace_one({"_id": day}, {"_id": day, **doc}, upsert=True)
        db[COLLECTION].delete_many({"checkedAt": {"$lt": at - timedelta(days=KEEP_DAYS)}})
    return doc


def summary(doc: dict) -> dict:
    """Small enough for the job log."""
    return {"status": doc["status"], "attention": doc["attention"], "jobs": len(doc["jobs"]), "passed": sum(j["gate"] == gate.PASSED for j in doc["jobs"]),
            "changedInputs": [f"{i['job']}:{i['what']}" for i in doc["inputs"] if i["status"] == drift.CHANGED], "errors": doc["errors"]}


# ---------------------------------------------------------------- inputs: then
def similar_news(texts: list[str], right: np.ndarray, words_now: float) -> dict:
    """The test headlines at least as long as a typical one today: was the model as good on those?"""
    long = np.array([len(t.split()) for t in texts]) >= words_now
    return {"words": words_now, "n": int(long.sum()), "right": float(right[long].mean()), "otherN": int((~long).sum()), "otherRight": float(right[~long].mean())}


def similar_energy(size: dict[str, float], factor: dict[str, float], estimated: list[str]) -> dict:
    """The companies it estimates are smaller than those it learned from. `asSmall` = tested companies as small as a typical
    estimated one; the smallest third of the tested ones is the nearest evidence there is. Errors come from cross-validation,
    so each company was estimated by a model that had not seen it."""
    known = {s: v for s, v in size.items() if v is not None and np.isfinite(v)}
    tested = sorted((s for s, f in factor.items() if f and s in known), key=known.get)
    typical = float(np.median([known[s] for s in estimated if s in known]))
    off = [abs(np.log10(factor[s])) for s in tested]
    third = len(tested) // 3
    return {"asSmall": sum(known[s] <= typical for s in tested), "n": third, "timesOff": float(10 ** np.mean(off[:third])),
            "otherN": len(tested) - third, "otherTimesOff": float(10 ** np.mean(off[third:]))}


def build_reference(db, path=REFERENCE) -> dict:
    """Run once after (re)training. News: the model's own answers on its test headlines. Recommendations: today's table.
    Energy: the companies it learned from next to the companies it estimates."""
    import pandas as pd
    from src.ml import esg_prediction as esg
    from src.news import sentiment as s
    test = s.load()["test"]
    _, model, aware = s.load_selected()
    texts, names, labels = s._cols(test)
    probs = model.predict_proba(texts, names if aware else [""] * len(texts))
    answers = np.asarray(probs).argmax(axis=1)
    picked = pd.Series(answers).value_counts()
    typical = float(np.median(news_now(db, datetime.now(timezone.utc))["words"]))
    feats = esg.build_features(db)
    preds = list(db["esgpredictions"].find({"isLatest": True}, {"_id": 0, "symbol": 1, "predictions.energy": 1}))
    kinds = {p["symbol"]: ((p.get("predictions") or {}).get("energy") or {}).get("kind") for p in preds}
    group = {"learned": [k for k, v in kinds.items() if v == "out_of_fold_check"], "estimated": [k for k, v in kinds.items() if v == "estimate"]}
    factor = {p["symbol"]: p["predictions"]["energy"].get("factor") for p in preds if kinds[p["symbol"]] == "out_of_fold_check"}
    doc = {"recordedAt": datetime.now(timezone.utc).isoformat(), "version": VERSION,
           "news": {"source": "the sentiment model's answers on its 2,118 test headlines", "moods": {s.LABEL_NAMES[int(k)]: int(v) for k, v in picked.items()},
                    "words": sample([len(t.split()) for t in texts]), "sure": sample(np.asarray(probs).max(axis=1))},
           "reco": {k: sample(v) for k, v in reco_now(db).items()},
           "esg": {g: {k: sample(feats.loc[feats.index.intersection(rows), k]) for k in ESG_FEATURES} for g, rows in group.items()},
           "similar": {"news_sentiment": similar_news(texts, answers == labels, typical),
                       "energy": similar_energy(feats["logMarketCap"].to_dict(), factor, group["estimated"])}}
    path.write_text(json.dumps(doc) + "\n", encoding="utf-8")
    return {"similar": doc["similar"], "news": len(texts), **{g: len(r) for g, r in group.items()}}
