"""Weighting-method comparison (configured vs equal vs PCA) and prior-year records from BRSR."""
from datetime import date

import numpy as np

from src.esg.methods import compare_methods, equal_weight_method, mean_rank_shift, pca_weights, spearman, top_overlap
from src.esg.metrics import derive_indicators, load_methodology
from src.esg.pipeline import PRIOR_BASIS, prior_year_records
from src.esg.scoring import score_year
from tests.test_esg import FULL_RAW

M = load_methodology()


def test_equal_weight_method_does_not_touch_production_config():
    eq = equal_weight_method(M)
    assert all(i["weight"] == 1.0 for i in eq["indicators"])
    assert abs(sum(eq["pillarWeights"].values()) - 1) < 1e-9 and len(set(eq["pillarWeights"].values())) == 1
    assert any(i["weight"] != 1.0 for i in M["indicators"]) or M["pillarWeights"] != eq["pillarWeights"]


def test_rank_agreement_metrics():
    a = {"A": 90, "B": 80, "C": 70, "D": 60}
    assert spearman(a, a) == 1.0
    assert spearman(a, {"A": 60, "B": 70, "C": 80, "D": 90}) == -1.0
    assert spearman({"A": 1, "B": 2}, {"A": 1, "B": 2}) is None  # too few
    assert top_overlap(a, {"A": 1, "B": 2, "C": 3, "D": 4}, k=2) == 0
    assert mean_rank_shift(a, a) == 0.0


def test_pca_weights_follow_correlation_and_need_enough_data():
    rng = np.random.default_rng(0)
    syms = [f"S{i}" for i in range(30)]
    base = rng.normal(size=30)
    ind = {
        "a": {s: 50 + 20 * base[i] for i, s in enumerate(syms)},
        "b": {s: 50 + 20 * base[i] + rng.normal() for i, s in enumerate(syms)},  # moves with a
        "c": {s: 50 + 20 * rng.normal() for s in syms},  # independent
        "sparse": {s: 50.0 for s in syms[:5]},  # 17% coverage: left out
    }
    out = pca_weights(ind, syms, ["a", "b", "c", "sparse"])
    assert out["used"] == ["a", "b", "c"]
    assert abs(sum(out["weights"].values()) - 1) < 1e-3
    assert out["eigenvalues"][0] > 1.5 and out["retained"] >= 1
    assert pca_weights(ind, syms[:5], ["a", "b", "c"])["weights"] == {}  # < 10 companies


def _companies(n=12):
    out = []
    for i in range(n):
        raw = {k: (v * (1 + i) if k in ("scope1Emissions", "scope2Emissions", "energyTotal", "waterWithdrawal") else v)
               for k, v in FULL_RAW.items()}
        raw["employeesWomen"] = 1000 + 300 * ((i * 7) % 12)
        raw["ltifr"] = 0.1 + 0.05 * ((i * 5) % 12)
        out.append({"symbol": f"C{i}", "sector": "X", "raw": raw, "indicators": derive_indicators(raw),
                    "assurance": "limited", "excluded": []})
    return out


def test_compare_methods_scores_every_company_three_ways():
    cos = _companies()
    fresh = {c["symbol"]: 1.0 for c in cos}
    prod = score_year(cos, M, fresh)
    per, summary = compare_methods(cos, M, fresh, prod)
    assert set(per) == {c["symbol"] for c in cos}
    assert all(per[s]["weighted"] == prod[s]["esgScore"] for s in per)
    assert summary["selected"] == "weighted" and summary["selectionReason"]
    assert {(p["a"], p["b"]) for p in summary["agreement"]} == {("weighted", "equal"), ("weighted", "pca"), ("equal", "pca")}
    we = next(p for p in summary["agreement"] if p["b"] == "equal")
    assert we["spearman"] is not None and -1 <= we["spearman"] <= 1
    assert summary["methods"]["pca"]["weights"]  # enough varying indicators for PCA


def test_prior_year_record_from_filing_previous_column():
    m = {"symbol": "ABC", "fiscalYear": "FY26", "periodEnd": date(2026, 3, 31), "raw": {"revenueCr": 1000.0, "boardSize": 10},
         "previousRaw": {"scope1Emissions": 5.0, "energyTotal": 9.0}, "assurance": "limited", "sourceType": "xbrl"}
    rev = {("ABC", "FY25"): 900.0, ("ABC", "FY26"): 1200.0}  # consolidated statements, different basis
    [p] = prior_year_records([m], {("ABC", "FY26")}, rev)
    assert p["fiscalYear"] == "FY25" and p["periodEnd"] == date(2025, 3, 31)
    assert p["sourceType"] == PRIOR_BASIS and p["assurance"] is None and p["previousRaw"] is None
    assert p["raw"]["revenueCr"] == 750.0  # 1000 × 900/1200: the filing's own basis, scaled by the revenue change
    assert "boardSize" not in p["raw"]  # current-year-only items are never copied back
    # a real FY25 filing wins; no statements for both years → revenue stays missing
    assert prior_year_records([m], {("ABC", "FY26"), ("ABC", "FY25")}, rev) == []
    assert prior_year_records([m], {("ABC", "FY26")}, {})[0]["raw"]["revenueCr"] is None
