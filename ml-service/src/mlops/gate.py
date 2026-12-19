"""The quality gate: a model may be used only if it did better than a simple method in its stored test.

Reads `modelevaluations` (written by each module's training/evaluation run) and never re-computes or rounds a result up.
`ours` and `simple` are the same measurement on the same test data. A task without a stored test is "not_tested", not a pass.
"""
from __future__ import annotations

from typing import Any

PASSED, FAILED, NOT_TESTED = "passed", "failed", "not_tested"


def _num(v: Any) -> float | None:
    """A stored metric is a number or {mean, std} over repeats/seeds."""
    if isinstance(v, dict):
        v = v.get("mean")
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v else None


def get(doc: dict | None, path: str) -> float | None:
    cur: Any = doc
    for key in path.split("."):
        if not isinstance(cur, dict):
            return None
        cur = cur.get(key)
    return _num(cur)


def better(ours: float | None, simple: float | None, higher: bool) -> str:
    if ours is None or simple is None:
        return NOT_TESTED
    return PASSED if (ours > simple if higher else ours < simple) else FAILED


def _entry(key: str, module: str, doc: dict | None, *, metric: str, ours, simple, simple_name: str | None, higher: bool = True,
           status: str | None = None, in_use: bool, **extra) -> dict:
    return {"key": key, "module": module, "metric": metric, "ours": ours, "simple": simple, "simpleName": simple_name, "higherIsBetter": higher,
            "gate": status or better(ours, simple, higher), "inUse": bool(in_use and doc), "method": (doc or {}).get("modelLabel") or (doc or {}).get("model"),
            "version": (doc or {}).get("version"), "runId": (doc or {}).get("mlflowRunId"), "trainedAt": (doc or {}).get("trainedAt"), **extra}


def _m4(rows: list[dict], target: str, key: str) -> dict:
    mine = [r for r in rows if r.get("module") == "M4" and r.get("target") == target]
    best = next((r for r in mine if r.get("bestLearned")), None)
    base = min((r for r in mine if r.get("isBaseline") and get(r, "metrics.mae") is not None), key=lambda r: get(r, "metrics.mae"), default=None)
    beats = (best or {}).get("beatsBaselines")
    # The stored decision is stricter than "a lower average error": it must also hold in a paired test (src/ml/esg_prediction.py).
    status = NOT_TESTED if best is None or base is None else PASSED if beats else FAILED
    return _entry(key, "M4", best, metric="mae", ours=get(best, "metrics.mae"), simple=get(base, "metrics.mae"), simple_name=(base or {}).get("modelLabel"),
                  higher=False, status=status, in_use=bool(best and best.get("usedForEstimates")), n=(best or {}).get("n"), unit=(best or {}).get("unit"),
                  scale="log10" if (best or {}).get("targetKind") == "log_amount" else "points")


def _pick(rows: list[dict], module: str, task: str, model: str | None = None, target: str | None = None) -> dict | None:
    """The named model, or the one its training run selected."""
    return next((r for r in rows if r.get("module") == module and r.get("task") == task and (target is None or r.get("target") == target)
                 and (r.get("model") == model if model else r.get("selected"))), None)


def entries(rows: list[dict]) -> list[dict]:
    """One line per job ECONEX wanted a model for, in the order the page shows them."""
    out = []
    mood, vader = _pick(rows, "M6", "news_sentiment"), _pick(rows, "M6", "news_sentiment", "vader")
    out.append(_entry("news_sentiment", "M6", mood, metric="results.test.macroF1", ours=get(mood, "results.test.macroF1"), simple=get(vader, "results.test.macroF1"),
                      simple_name="word list", in_use=True, n=get(mood, "results.test.n"),
                      elsewhere={"ours": get(mood, "results.twitter.macroF1"), "simple": get(vader, "results.twitter.macroF1"), "n": get(mood, "results.twitter.n")},
                      right=get(mood, "results.test.accuracy")))
    claim, words = _pick(rows, "M5", "claim_detection"), _pick(rows, "M5", "claim_detection", "keyword")
    out.append(_entry("claim_detection", "M5", claim, metric="results.test.f1", ours=get(claim, "results.test.f1"), simple=get(words, "results.test.f1"),
                      simple_name="keywords", in_use=True, n=get(claim, "results.test.n"),
                      elsewhere={"ours": get(claim, "results.outOfDomain.f1"), "simple": get(words, "results.outOfDomain.f1"), "n": get(claim, "results.outOfDomain.n")},
                      right=get(claim, "results.test.accuracy")))
    gw, words = _pick(rows, "M5", "greenwashing_classification"), _pick(rows, "M5", "greenwashing_classification", "keyword")
    out.append(_entry("greenwashing_classification", "M5", gw, metric="results.crossValidation.f1", ours=get(gw, "results.crossValidation.f1"),
                      simple=get(words, "results.crossValidation.f1"), simple_name="keywords", in_use=True, n=get(gw, "results.crossValidation.n"),
                      right=get(gw, "results.crossValidation.accuracy")))
    ret, bm = _pick(rows, "M5", "evidence_retrieval"), _pick(rows, "M5", "evidence_retrieval", "bm25")
    out.append(_entry("evidence_retrieval", "M5", ret, metric="results.all.hit5", ours=get(ret, "results.all.hit5"), simple=get(bm, "results.all.hit5"),
                      simple_name="keyword search", in_use=True, n=((ret or {}).get("data") or {}).get("queries")))
    out.append(_m4(rows, "energy", "energy"))
    rec, big = _pick(rows, "M8", "recommendation"), _pick(rows, "M8", "recommendation", "largest")
    breaks = get(rec, "results.limitBreaks")
    fit, fit0 = get(rec, "results.fit"), get(big, "results.fit")
    out.append(_entry("recommendation", "M8", rec, metric="results.fit", ours=fit, simple=fit0, simple_name="biggest companies", in_use=True,
                      n=get(rec, "results.lists"), status=FAILED if breaks else None, limitBreaks={"ours": breaks, "simple": get(big, "results.limitBreaks")}))
    calm, equal = _pick(rows, "M9", "portfolio", "min_risk"), _pick(rows, "M9", "portfolio", "equal")
    p = get(calm, "results.vsEqual.volatility.p")  # the claim of this mix is smaller swings, so that is what must hold
    worst = better(get(calm, "results.all.volatility"), get(equal, "results.all.volatility"), False)
    out.append(_entry("portfolio", "M9", calm, metric="results.all.volatility", ours=get(calm, "results.all.volatility"), simple=get(equal, "results.all.volatility"),
                      simple_name="equal amounts", higher=False, in_use=True, status=worst if worst != PASSED or (p is not None and p < 0.05) else FAILED, pValue=p, returnProven=(get(calm, "results.vsEqual.returnPerRisk.pHolm") or 1.0) < 0.05,
                      worstFall={"ours": get(calm, "results.all.worstFall"), "simple": get(equal, "results.all.worstFall")},
                      period={k: ((calm or {}).get("data") or {}).get(k) for k in ("from", "to")}))
    bot = _pick(rows, "M10", "assistant", "rules+minilm+guard")
    out.append(_entry("assistant", "M10", bot, metric="results.search.plain", ours=get(bot, "results.search.plain"), simple=get(bot, "results.search.plainKeywordOnly"),
                      simple_name="keyword search", in_use=True, n=get(bot, "results.search.questions"),
                      held={"right": get(bot, "results.plan.right"), "asked": get(bot, "results.plan.questions")},
                      guard={"stopped": get(bot, "results.guard.wrongStopped"), "wrong": get(bot, "results.guard.wrong")}))
    for target, key in (("esgScore", "esg_score"), ("E", "esg_e"), ("S", "esg_s"), ("G", "esg_g"), ("emissions", "emissions"), ("water", "water")):
        out.append(_m4(rows, target, key))
    ups = [r for r in rows if r.get("module") == "M7" and r.get("target") == "direction" and r.get("featureSet") == "price_news"]
    up = max(ups, key=lambda r: get(r, "results.all.accuracy") or 0, default=None)
    verdict = ((up or {}).get("verdict") or {}).get("all")
    beats = better(get(up, "results.all.accuracy"), get(up, "results.naive.accuracy"), True)
    out.append(_entry("news_impact", "M7", up, metric="results.all.accuracy", ours=get(up, "results.all.accuracy"), simple=get(up, "results.naive.accuracy"),
                      simple_name="always the same answer", in_use=False, n=get(up, "results.all.n"), status=FAILED if beats == PASSED and verdict != "news_helps" else None))
    return out


def problems(items: list[dict]) -> list[str]:
    """Jobs whose model is in use without a passed test: this must always be empty."""
    return [i["key"] for i in items if i["inUse"] and i["gate"] != PASSED]
