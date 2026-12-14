"""Phase 4 (Modules 4 + 5): rules, metrics, model selection and the API guard rails.
No trained model or database is needed: fixtures are synthetic."""
import math

import numpy as np
import pandas as pd
import pytest

from src.ml import esg_prediction as ep
from src.ml.greenwashing import analyzer, retrieval, text
from src.ml.greenwashing import train as gw


# ---------------------------------------------------------------- Module 5 rules
@pytest.mark.parametrize("sentence, signal", [
    ("We reduced Scope 1 emissions by 18% compared with FY22.", "quantity"),
    ("We aim to be net zero by 2040.", "targetYear"),
    ("Water use fell versus the previous year.", "baseline"),
    ("Our GHG inventory is assured by a third-party.", "assurance"),
])
def test_specificity_signals(sentence, signal):
    s = analyzer.specificity(sentence)
    assert s["signals"][signal] is True
    assert s["vague"] is False


def test_vague_claim_has_no_signals():
    s = analyzer.specificity("We are deeply committed to a greener, more sustainable planet.")
    assert s == {"signals": {"quantity": False, "targetYear": False, "baseline": False, "assurance": False}, "score": 0, "vague": True}


METRICS = {"fiscalYear": "FY25",
           "raw": {"scope1Emissions": 80.0, "scope2Emissions": 40.0, "energyTotal": 1000.0, "energyRenewable": 300.0, "waterWithdrawal": 500.0},
           "previousRaw": {"scope1Emissions": 60.0, "scope2Emissions": 40.0, "energyTotal": 1000.0, "energyRenewable": 200.0, "waterWithdrawal": 600.0}}


def _verdict(sentence, metric, growth=None):
    checks = analyzer.data_checks(sentence, METRICS, growth)
    return next(c for c in checks if c["metric"] == metric)


def test_claim_against_figures():
    # emissions rose 100 → 120: a "reduced" claim is not supported by the company's own figures
    c = _verdict("We reduced our carbon emissions this year.", "scope12")
    assert (c["previous"], c["current"], c["verdict"]) == (100.0, 120.0, "not_supported")
    assert c["change"] == pytest.approx(0.2)
    # ...unless revenue grew faster, then it fell per rupee of revenue
    assert _verdict("We reduced our carbon emissions this year.", "scope12", growth=0.35)["verdict"] == "consistent_relative"
    # water fell 600 → 500: consistent
    assert _verdict("We reduced water withdrawal.", "waterWithdrawal")["verdict"] == "consistent"
    # renewable share rose 20% → 30% (percentage points)
    r = _verdict("We increased the use of renewable energy.", "renewableShare")
    assert r["verdict"] == "consistent" and r["changeKind"] == "percentage points" and r["change"] == pytest.approx(10)
    # energy flat; renewable sentence is not also checked against total energy
    assert all(c["metric"] != "energyTotal" for c in analyzer.data_checks("We increased renewable energy.", METRICS))
    assert _verdict("We cut our energy consumption.", "energyTotal")["verdict"] == "flat"


def test_aims_and_general_statements_are_not_checked_as_results():
    for sentence in ("We are committed to reducing our carbon emissions.", "Trees reduce carbon in the air.",
                     "Better processes can reduce emissions.", "Hybrid vehicles are expected to result in reduced emissions."):
        assert _verdict(sentence, "scope12")["verdict"] == "aim_only", sentence
    assert _verdict("We reduced our carbon emissions this year.", "scope12")["verdict"] == "not_supported"


def test_no_direction_or_no_data_never_gives_a_verdict():
    assert _verdict("Our emissions are reported in the table below.", "scope12")["verdict"] == "context_only"
    missing = analyzer.data_checks("We reduced waste.", METRICS)
    assert missing[0]["verdict"] == "no_data"
    assert analyzer.data_checks("We reduced emissions.", None) == []


def test_review_priority_is_transparent():
    claim = {"checks": [{"verdict": "not_supported"}], "specificity": {"vague": True}, "gwProb": 0.9}
    assert analyzer.priority(claim) == 5
    assert analyzer.review_reasons(claim) == ["figures moved the other way", "no number, year, baseline or assurance",
                                              "greenwashing model flags this wording"]
    assert analyzer.priority({"checks": [], "specificity": {"vague": False}, "gwProb": None}) == 0


def test_text_cleaning_and_passages():
    assert text.clean("A &amp; B <b>bold</b>") == "A & B bold"
    long = " ".join(f"Sentence number {i} is here." for i in range(60))
    ps = text.passages(long, max_words=90)
    assert len(ps) > 1 and all(len(p.split()) <= 100 for p in ps)


# ---------------------------------------------------------------- Module 5 metrics
def test_ranking_scores():
    order = np.array([3, 1, 2, 0])
    s = retrieval.score_ranking(order, {1})
    assert s["hit1"] == 0.0 and s["hit5"] == 1.0 and s["mrr10"] == 0.5
    assert s["ndcg10"] == pytest.approx(1 / math.log2(3))
    assert retrieval.score_ranking(np.array([1, 0]), {1})["ndcg10"] == 1.0


def test_rrf_rewards_agreement():
    a, b = np.array([0, 1, 2]), np.array([0, 2, 1])
    s = retrieval.rrf([a, b])
    assert s.argmax() == 0


def test_classifier_metrics_and_mcnemar():
    m = gw.metrics([1, 1, 0, 0], [0.9, 0.2, 0.1, 0.6])
    assert (m["precision"], m["recall"], m["accuracy"]) == (0.5, 0.5, 0.5)
    y = np.array([1] * 20)
    better, worse = np.ones(20, int), np.r_[np.zeros(10, int), np.ones(10, int)]
    assert gw.mcnemar(y, better, worse) == pytest.approx(2 * 0.5 ** 10)
    assert gw.mcnemar(y, better, better) is None


def test_keyword_baselines():
    p = gw.KeywordClaim().predict_proba(["We cut carbon emissions by 10%.", "Revenue grew 12%."])[:, 1]
    assert p[0] > p[1]


# ---------------------------------------------------------------- Module 4 selection
def _summary(best_mae, p_overall, p_sector, rep=5):
    base = {"overall_median": 10.0, "sector_median": 9.0}
    out = {b: {"metrics": {"mae": {"mean": v}}, "vsBaseline": None} for b, v in base.items()}
    for name, mae in (("linear", best_mae + 1), ("random_forest", best_mae), ("xgboost", best_mae + 0.5)):
        out[name] = {"metrics": {"mae": {"mean": mae}}, "vsBaseline": {
            "overall_median": {"wilcoxonP": p_overall, "repeatsBetter": rep}, "sector_median": {"wilcoxonP": p_sector, "repeatsBetter": rep}}}
    return out


def test_model_must_beat_both_baselines_to_be_used():
    assert ep.choose(_summary(7.0, 0.001, 0.01)) == ("random_forest", True, "random_forest")
    # significant against one baseline only → the better baseline is used
    assert ep.choose(_summary(7.0, 0.001, 0.2)) == ("random_forest", False, "sector_median")
    # a lower MAE that wins in only 3 of 5 repeats is not enough
    assert ep.choose(_summary(7.0, 0.001, 0.001, rep=3))[1] is False


def test_metrics_and_interval():
    y = np.array([10.0, 20.0, 30.0, 40.0])
    m = ep._metrics(y, y + np.array([1, -1, 12, 0]))
    assert m["mae"] == pytest.approx(3.5) and m["close"] == 0.75
    oof = np.c_[y + 1, y - 3]
    assert ep.interval_halfwidth(oof, y, 0.5) == pytest.approx(2.0)


def test_clip_learns_limits_on_training_fold_only():
    c = ep.Clip().fit(pd.DataFrame({"a": np.arange(100.0)}))
    out = c.transform(pd.DataFrame({"a": [-50.0, 50.0, 500.0]}))
    assert out[0, 0] == pytest.approx(np.percentile(np.arange(100.0), 2))
    assert out[1, 0] == 50.0 and out[2, 0] == pytest.approx(np.percentile(np.arange(100.0), 98))


def test_baselines_predict_medians():
    X = pd.DataFrame({"sector": ["A", "A", "A", "B", "B"], "x": [1, 2, 3, 4, 5]})
    y = pd.Series([1.0, 2.0, 3.0, 10.0, 30.0])
    assert ep.OverallMedian().fit(X, y).predict(X.iloc[:1])[0] == 3.0
    assert list(ep.SectorMedian().fit(X, y).predict(X.iloc[[0, 3]])) == [2.0, 20.0]


# ---------------------------------------------------------------- API guard rails
def test_check_endpoint_validation_and_untrained_models(client, auth):
    url = "/ml/greenwashing/check"
    assert client.post(url, json={"text": "We cut emissions by 10%."}).status_code == 401
    assert client.post(url, json={"text": "short"}, headers=auth).status_code == 422
    assert client.post(url, json={"text": "We cut emissions by 10%.", "symbol": "BAD SYMBOL!"}, headers=auth).status_code == 422
    analyzer._selected.cache_clear()
    analyzer._model.cache_clear()
    r = client.post(url, json={"text": "We cut emissions by 10% versus FY22."}, headers=auth)
    assert r.status_code == 503


def test_share_above_100_percent_is_not_used():
    m = {"raw": {"wasteRecovered": 112.0, "wasteGenerated": 100.0}, "previousRaw": {"wasteRecovered": 50.0, "wasteGenerated": 100.0}}
    c = analyzer.data_checks("We increased waste recycling.", m)[0]
    assert c["metric"] == "wasteRecoveredShare" and c["verdict"] == "no_data"


def test_baseline_year_is_not_a_target():
    s = analyzer.specificity("We reduced emissions by 18% compared with FY22.")["signals"]
    assert s["baseline"] and s["quantity"] and not s["targetYear"]
    assert analyzer.specificity("We target net zero by FY40.")["signals"]["targetYear"]
