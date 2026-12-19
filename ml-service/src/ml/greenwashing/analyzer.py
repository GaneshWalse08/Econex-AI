"""Greenwashing analyzer: trained models + transparent checks applied to a company's BRSR text.

For every sentence that mentions an environmental topic:
  1. claim detection (selected model): is it an environmental claim?
  2. specificity signals (rules): a number with a unit, a target year, a baseline, third-party
     assurance. A claim with none of them is "vague".
  3. claim-vs-data check (rules): if the claim talks about emissions, energy, renewables, water or
     waste and says it reduced / increased something, compare with the company's own official
     FY figures (current year vs the prior-year column of the same filing).
  4. greenwashing-model signal (selected model trained on EmeraldData): a second opinion only;
     it was trained on news-style claims, not on BRSR sentences.
  5. evidence: the most relevant other passages of the same filing (selected retriever).
Nothing here concludes that a company is greenwashing; it lists claims worth reviewing and why.

  python -m src.ml.greenwashing.analyzer run [--symbols TCS,INFY] [--no-db]
"""
from __future__ import annotations

import argparse
import json
import logging
import re
import sys
from collections import defaultdict
from functools import lru_cache

import numpy as np

from src.ml.common import artifacts_dir, now, online_models, small_models
from src.ml.greenwashing.train import ENV_WORDS, VERSION

log = logging.getLogger("greenwashing.analyzer")
CLAIM_THRESHOLD = 0.5
GW_THRESHOLD = 0.5
MAX_CLAIMS_STORED = 60
REVIEW_AT = 2  # one weak signal alone (vague wording OR the wording model) is not enough to ask for review
FLAT = 0.01  # changes within ±1% count as "about the same"

# ---------------------------------------------------------------- specificity (rules)
QUANTITY = re.compile(r"\d[\d,.]*\s*(%|per ?cent|percent|tco2e?|tonnes?|mt\b|kl\b|kilolit|gj\b|mwh|kwh|mw\b|gw\b|"
                      r"crore|lakh|million|billion|trees|hectares?|acres?|litres?|m3|units)", re.I)
# a deadline ("by 2030", "until FY30", "target … 2035") or any year from 2030 on; a past year
# after "by"/"from"/"compared with" is a baseline, not a target
TARGET_YEAR = re.compile(r"\b(by|till|until|before)\s+(the\s+(year|end of)\s+)?(20[3-7]\d|FY\s?'?[3-7]\d)\b|"
                         r"\btarget(ed|s)?\b[^.]{0,40}?\b(20[2-7]\d|FY\s?'?[2-7]\d)\b|\b20[3-7]\d\b", re.I)
BASELINE = re.compile(r"\b(compared (to|with)|vs\.?|versus|from (the )?(fy|20\d\d)|over (the )?(previous|last)|baseline|base year|"
                      r"y-?o-?y|year[- ]on[- ]year)\b", re.I)
ASSURED = re.compile(r"\b(assur\w*|verif\w*|audit\w*|certif\w*|sbti|science[- ]based|iso ?14001|iso ?50001|third[- ]party|cdp)\b", re.I)


def specificity(text: str) -> dict:
    signals = {"quantity": bool(QUANTITY.search(text)), "targetYear": bool(TARGET_YEAR.search(text)),
               "baseline": bool(BASELINE.search(text)), "assurance": bool(ASSURED.search(text))}
    return {"signals": signals, "score": sum(signals.values()), "vague": not any(signals.values())}


# ---------------------------------------------------------------- claim vs data (rules)
REDUCE = re.compile(r"\b(reduc\w*|lower\w*|cut|cutting|decreas\w*|sav(e|ed|ing|ings)|conserv\w*|minimi[sz]\w*|"
                    r"efficien\w*|declin\w*|avoid\w*|curb\w*)\b", re.I)
INCREASE = re.compile(r"\b(increas\w*|expand\w*|scal(e|ed|ing) up|higher|grow\w*|boost\w*|added|adding|enhanc\w*|"
                      r"improv\w*|more)\b", re.I)
# A direction counts as CLAIMED only when the sentence reports a change that happened
# ("reduced", "lowered by 12%"), not an aim, a practice or a general statement ("can reduce",
# "committed to reducing", "trees reduce run-off"). Aims are shown as context with their own label.
ACHIEVED_REDUCE = re.compile(r"\b(reduced|lowered|decreased|declined|cut (down )?(by|our|its|the)|saved|avoided|curbed|"
                             r"minimi[sz]ed|reduction (of|in) [^.]{0,60}?\bby\b|fell|dropped)\b", re.I)
ACHIEVED_INCREASE = re.compile(r"\b(increased|expanded|added|scaled up|grew|boosted|enhanced|improved|raised|rose|"
                               r"increase (of|in) [^.]{0,60}?\bby\b)\b", re.I)
HEDGE = re.compile(r"\b(can|could|may|might|will|would|should|aims?|aiming|plans?|planning|intends?|committed|commitment|"
                   r"strives?|seeks?|endeavou?rs?|targets?|goal|opportunit\w*|help(s)?|expected|expects?|likely|potential(ly)?)\b", re.I)

DATA_TOPICS = [
    ("emissions", re.compile(r"\b(emission\w*|ghg|greenhouse|carbon|co2|decarboni[sz]\w*)\b", re.I), "scope12", "decrease"),
    ("renewable energy", re.compile(r"\b(renewable\w*|solar|wind|green (energy|power|electricity))\b", re.I), "renewableShare", "increase"),
    ("energy", re.compile(r"\benergy\b", re.I), "energyTotal", "decrease"),
    ("water", re.compile(r"\bwater\b", re.I), "waterWithdrawal", "decrease"),
    ("waste recovery", re.compile(r"\b(recycl\w*|reus\w*|recover\w*|circular)\b", re.I), "wasteRecoveredShare", "increase"),
    ("waste", re.compile(r"\bwaste\b", re.I), "wasteGenerated", "decrease"),
]
METRIC_INFO = {"scope12": ("Scope 1 + 2 emissions", "tCO2e"), "renewableShare": ("Renewable share of energy", "%"),
               "energyTotal": ("Total energy used", "GJ"), "waterWithdrawal": ("Water withdrawn", "kL"),
               "wasteRecoveredShare": ("Share of waste recycled or recovered", "%"), "wasteGenerated": ("Waste generated", "tonnes")}


def metric_pair(raw: dict, prev: dict, key: str) -> tuple[float | None, float | None]:
    def get(d):
        if key == "scope12":
            a, b = d.get("scope1Emissions"), d.get("scope2Emissions")
            return a + b if a is not None and b is not None else None
        # a share above 100% is not a usable figure (e.g. waste recovered from earlier years' stock)
        if key == "renewableShare":
            r, t = d.get("energyRenewable"), d.get("energyTotal")
            return 100 * r / t if r is not None and t and r <= t else None
        if key == "wasteRecoveredShare":
            r, t = d.get("wasteRecovered"), d.get("wasteGenerated")
            return 100 * r / t if r is not None and t and r <= t else None
        return d.get(key)
    return get(prev or {}), get(raw or {})


def data_checks(text: str, metrics_doc: dict | None, revenue_growth: float | None = None) -> list[dict]:
    """One check per data topic the sentence talks about (most specific topic first)."""
    if not metrics_doc:
        return []
    out, used = [], set()
    reduces, increases = bool(REDUCE.search(text)), bool(INCREASE.search(text))
    hedged = bool(HEDGE.search(text))
    did_reduce = bool(ACHIEVED_REDUCE.search(text)) and not hedged
    did_increase = bool(ACHIEVED_INCREASE.search(text)) and not hedged
    for topic, rx, key, natural in DATA_TOPICS:
        if not rx.search(text) or key in used:
            continue
        if topic == "energy" and any(c["metric"] == "renewableShare" for c in out):
            continue  # "renewable energy" is handled by the renewable topic
        if topic == "waste" and any(c["metric"] == "wasteRecoveredShare" for c in out) and not reduces:
            continue
        used.add(key)
        prev, cur = metric_pair(metrics_doc.get("raw"), metrics_doc.get("previousRaw"), key)
        label, unit = METRIC_INFO[key]
        # the direction the sentence claims, only in the topic's natural sense ("reduced emissions",
        # "increased renewable share"); anything else is shown as context without a verdict
        claimed = "decrease" if natural == "decrease" and did_reduce else "increase" if natural == "increase" and did_increase else None
        aim = claimed is None and ((natural == "decrease" and reduces) or (natural == "increase" and increases))
        chk = {"topic": topic, "metric": key, "label": label, "unit": unit, "previous": prev, "current": cur,
               "fiscalYear": metrics_doc.get("fiscalYear"), "claimedDirection": claimed}
        if prev is None or cur is None:
            chk.update({"verdict": "no_data", "note": "The filing does not give both years of this figure."})
        else:
            change = (cur - prev) if unit == "%" else ((cur - prev) / prev if prev else None)
            chk["change"] = None if change is None else round(change, 4)
            chk["changeKind"] = "percentage points" if unit == "%" else "relative"
            if change is None:
                chk.update({"verdict": "no_data", "note": "The previous year is zero, so a change cannot be computed."})
            elif aim:
                chk.update({"verdict": "aim_only", "note": "The sentence describes an aim, a practice or a general effect, not a change achieved this year; the trend is shown for context."})
            elif claimed is None:
                chk.update({"verdict": "context_only", "note": "The sentence does not say the figure went up or down; the trend is shown for context."})
            else:
                flat = abs(change) <= (1.0 if unit == "%" else FLAT)
                good = change < 0 if claimed == "decrease" else change > 0
                if flat:
                    chk.update({"verdict": "flat", "note": "The reported figure barely changed between the two years."})
                elif good:
                    chk.update({"verdict": "consistent", "note": "The reported figures moved in the direction the sentence describes."})
                elif claimed == "decrease" and unit != "%" and revenue_growth is not None and change < revenue_growth:
                    chk.update({"verdict": "consistent_relative", "revenueGrowth": round(revenue_growth, 4),
                                "note": "The total went up, but less than revenue, so it fell per rupee of revenue."})
                else:
                    chk.update({"verdict": "not_supported", "note": "The company's reported total moved the other way from what the sentence describes. The sentence may be about one site or project, so read it in context."})
        out.append(chk)
    return out


# ---------------------------------------------------------------- models
@lru_cache
def _selected(kind: str) -> str:
    if small_models():
        return "logistic_regression"
    p = artifacts_dir() / "greenwashing" / f"{kind}_selected.json"
    return json.loads(p.read_text(encoding="utf-8"))["model"]


@lru_cache
def _model(kind: str):
    """kind: claim | gw → (name, predict_proba(texts) -> np.ndarray)."""
    name = _selected(kind)
    d = artifacts_dir() / "greenwashing"
    if small_models():
        online_models()
    if name == "distilbert":
        from src.ml.greenwashing.transformer import DistilBertClassifier
        m = DistilBertClassifier.load(d / f"{kind}_distilbert")
        return name, m.predict_proba
    import joblib
    m = joblib.load(d / f"{kind}_{name}.joblib")
    return name, lambda texts: m.predict_proba(list(texts))[:, 1]


@lru_cache
def _retrieval():
    import pandas as pd
    d = artifacts_dir() / "greenwashing" / "retrieval"
    sel = json.loads((d / "selected.json").read_text(encoding="utf-8"))
    passages = pd.read_parquet(d / "passages.parquet")
    emb = np.load(d / "embeddings.npy")
    by = defaultdict(list)
    for i, s in enumerate(passages["symbol"]):
        by[s].append(i)
    return sel["retriever"], passages, emb, dict(by)


def evidence(symbol: str, queries: list[str], exclude: list[str | None] | None = None, k: int = 3) -> list[list[dict]]:
    from src.ml.greenwashing import retrieval
    if small_models():  # keyword search over the passages in the database (src/ml/greenwashing/publish.py)
        name, emb, idx = "bm25", None, None
        rows = _stored_passages(symbol) if queries else []
        texts, sections = [r["text"] for r in rows], [r["section"] for r in rows]
    else:
        name, passages, emb, by = _retrieval()
        idx = by.get(symbol) or []
        texts, sections = passages["text"].iloc[idx].tolist(), [_section(e) for e in passages["element"].iloc[idx]]
    if not texts or not queries:
        return [[] for _ in queries]
    q_emb = retrieval.embed(queries) if name != "bm25" else None
    bm25 = retrieval.BM25Index(texts) if name != "sentence_transformer" else None
    out = []
    for qi, q in enumerate(queries):
        if name == "sentence_transformer":
            order = np.argsort(-(emb[idx] @ q_emb[qi]))
        elif name == "bm25":
            order = np.argsort(-bm25.scores(q))
        else:
            order = retrieval.rank_all(q, q_emb[qi], bm25, emb[idx])["hybrid"]
        ex = (exclude or [None] * len(queries))[qi]
        picked = []
        for j in order:
            if ex and ex in texts[j]:
                continue
            picked.append({"text": texts[j][:600], "section": sections[j]})
            if len(picked) == k:
                break
        out.append(picked)
    return out


def _stored_passages(symbol: str) -> list[dict]:
    from src.core.db import get_db
    return list(get_db()["reportpassages"].find({"symbol": symbol}, {"_id": 0, "text": 1, "section": 1}).sort("_id", 1))


def _section(element: str) -> str:
    """'DetailsOfWasteManagementPractices…ExplanatoryTextBlock' → 'Details of waste management practices…'."""
    e = element.replace("ExplanatoryTextBlock", "").replace("TextBlock", "")
    words = re.sub(r"(?<!^)(?=[A-Z][a-z])", " ", e).split()
    s = " ".join(words).lower()
    return (s[:1].upper() + s[1:])[:140]


def model_info() -> dict:
    return {"claim": _selected("claim"), "greenwashing": _selected("gw"), "retriever": "bm25" if small_models() else _retrieval()[0],
            "version": VERSION, "small": small_models()}


# ---------------------------------------------------------------- analysis
def review_reasons(claim: dict) -> list[str]:
    r = []
    if any(c["verdict"] == "not_supported" for c in claim["checks"]):
        r.append("figures moved the other way")
    if claim["specificity"]["vague"]:
        r.append("no number, year, baseline or assurance")
    if claim.get("gwProb") is not None and claim["gwProb"] >= GW_THRESHOLD:
        r.append("greenwashing model flags this wording")
    return r


def priority(claim: dict) -> int:
    """Transparent ordering for review: 3 points for figures moving the other way, 1 for vague
    wording, 1 for the greenwashing-model flag."""
    return (3 * any(c["verdict"] == "not_supported" for c in claim["checks"]) + int(claim["specificity"]["vague"])
            + int(claim.get("gwProb") is not None and claim["gwProb"] >= GW_THRESHOLD))


def analyse_sentences(sentences: list[dict], symbol: str | None, metrics_doc: dict | None,
                      revenue_growth: float | None, with_evidence: bool = True, keep_all: bool = False) -> list[dict]:
    """sentences: [{text, element?}] → analysed environmental claims (or every sentence if keep_all)."""
    if not sentences:
        return []
    _, claim_p = _model("claim")
    _, gw_p = _model("gw")
    texts = [s["text"] for s in sentences]
    cp = np.asarray(claim_p(texts), dtype=float)
    keep = [i for i in range(len(texts)) if keep_all or cp[i] >= CLAIM_THRESHOLD]
    if not keep:
        return []
    claim_texts = [texts[i] for i in keep]
    gp = np.asarray(gw_p(claim_texts), dtype=float)
    ev = evidence(symbol, claim_texts, claim_texts) if (with_evidence and symbol) else [[] for _ in keep]
    out = []
    for j, i in enumerate(keep):
        c = {"text": texts[i], "section": _section(sentences[i].get("element", "")) if sentences[i].get("element") else None,
             "claimProb": round(float(cp[i]), 3), "isClaim": bool(cp[i] >= CLAIM_THRESHOLD),
             "gwProb": round(float(gp[j]), 3) if cp[i] >= CLAIM_THRESHOLD else None,
             "specificity": specificity(texts[i]), "checks": data_checks(texts[i], metrics_doc, revenue_growth), "evidence": ev[j]}
        c["reviewReasons"] = review_reasons(c) if c["isClaim"] else []
        c["priority"] = priority(c) if c["isClaim"] else 0
        c["toReview"] = c["priority"] >= REVIEW_AT
        out.append(c)
    return out


def company_sentences(symbol: str) -> list[dict]:
    from src.ml.greenwashing import text
    from src.datasets.companies import XBRL_DIR
    out = []
    for p in sorted(XBRL_DIR.glob("*.xml")):
        ident, facts = text.filing_text(p)
        sym = {"LTIM": "LTM"}.get((ident.get("NSESymbol") or "").strip().upper(), (ident.get("NSESymbol") or "").strip().upper())
        if sym != symbol:
            continue
        for f in facts:
            for s in text.sentences(f["text"]):
                if ENV_WORDS.search(s):  # only sentences that mention an environmental topic are scanned
                    out.append({"text": s, "element": f["element"]})
    seen, uniq = set(), []
    for s in out:
        k = s["text"].lower()
        if k not in seen:
            seen.add(k)
            uniq.append(s)
    return uniq


def analyse_company(db, symbol: str) -> dict | None:
    m = db["esgmetrics"].find_one({"symbol": symbol}, sort=[("periodEnd", -1)])
    f = db["financialfundamentals"].find_one({"symbol": symbol, "isLatest": True}) or {}
    rg = (f.get("ratios") or {}).get("revenueGrowth")
    sents = company_sentences(symbol)
    if not sents:
        return None
    claims = analyse_sentences(sents, symbol, m, rg)
    claims.sort(key=lambda c: (-c["priority"], -c["claimProb"]))
    verdicts = defaultdict(int)
    for c in claims:
        for chk in c["checks"]:
            verdicts[chk["verdict"]] += 1
    summary = {"sentencesScanned": len(sents), "claims": len(claims),
               "specific": sum(1 for c in claims if not c["specificity"]["vague"]),
               "vague": sum(1 for c in claims if c["specificity"]["vague"]),
               "gwFlagged": sum(1 for c in claims if (c["gwProb"] or 0) >= GW_THRESHOLD),
               "checks": dict(verdicts), "toReview": sum(1 for c in claims if c["priority"] >= REVIEW_AT)}
    summary["specificShare"] = round(summary["specific"] / summary["claims"], 3) if claims else None
    return {"symbol": symbol, "fiscalYear": (m or {}).get("fiscalYear"), "summary": summary,
            "claims": claims[:MAX_CLAIMS_STORED], "claimsStored": min(len(claims), MAX_CLAIMS_STORED),
            "models": model_info(), "thresholds": {"claim": CLAIM_THRESHOLD, "greenwashing": GW_THRESHOLD, "reviewPriority": REVIEW_AT},
            "version": VERSION, "computedAt": now()}


def run(db, symbols: list[str] | None = None, write_db: bool = True) -> dict:
    from pymongo import ReplaceOne
    syms = symbols or sorted(db["esgmetrics"].distinct("symbol"))
    docs = []
    for i, s in enumerate(syms, 1):
        d = analyse_company(db, s)
        if d:
            docs.append(d)
        if i % 10 == 0:
            log.info("  %d/%d companies analysed", i, len(syms))
    if write_db and docs:
        db["greenwashinganalyses"].create_index("symbol", unique=True)
        db["greenwashinganalyses"].bulk_write([ReplaceOne({"symbol": d["symbol"]}, d, upsert=True) for d in docs])
    return {"companies": len(docs), "claims": sum(d["summary"]["claims"] for d in docs),
            "toReview": sum(d["summary"]["toReview"] for d in docs),
            "notSupportedChecks": sum(d["summary"]["checks"].get("not_supported", 0) for d in docs)}


def check_text(db, text_in: str, symbol: str | None = None) -> dict:
    """Online check of user-supplied text (API). Every sentence is returned with its claim probability."""
    from src.ml.greenwashing import text
    t = text.clean(text_in)[:3000]
    sents = text.sentences(t) or ([t] if len(t) >= 10 else [])
    m, rg = None, None
    if symbol:
        m = db["esgmetrics"].find_one({"symbol": symbol}, sort=[("periodEnd", -1)])
        f = db["financialfundamentals"].find_one({"symbol": symbol, "isLatest": True}) or {}
        rg = (f.get("ratios") or {}).get("revenueGrowth")
    res = analyse_sentences([{"text": s} for s in sents[:20]], symbol, m, rg, keep_all=True)
    return {"symbol": symbol, "sentences": res, "models": model_info(),
            "thresholds": {"claim": CLAIM_THRESHOLD, "greenwashing": GW_THRESHOLD, "reviewPriority": REVIEW_AT},
            "dataYear": (m or {}).get("fiscalYear"), "truncated": len(sents) > 20}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    for noisy in ("httpx", "huggingface_hub", "sentence_transformers", "urllib3"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Module 5: analyse BRSR environmental claims")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--symbols")
    r.add_argument("--no-db", action="store_true")
    a = ap.parse_args()
    from src.core.db import get_db
    syms = [s.strip().upper() for s in a.symbols.split(",")] if a.symbols else None
    log.info("result: %s", json.dumps(run(get_db(), syms, not a.no_db), default=str))


if __name__ == "__main__":
    main()
