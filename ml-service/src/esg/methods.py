"""Comparison of three ESG weighting approaches on the SAME indicator percentiles (one reporting cycle).

1. Equal weight (baseline): every indicator counts the same inside its pillar and E, S, G count 1/3
   each. Same missing-data handling as the production method (completeness shrinkage toward peers).
2. Configured weights (production, `esg_methodology.json`): indicator and pillar weights chosen and
   documented in the methodology (materiality-based), see blueprint 10.
3. PCA-based weights (data-driven): weights derived from the correlation structure of the
   indicator percentiles, following the OECD/JRC *Handbook on Constructing Composite Indicators*
   (2008, §6.1): keep components with eigenvalue > 1 (Kaiser), and give each indicator
       w_j ∝ Σ_k  (λ_k / Σ_m λ_m) · loading_jk²        over retained components k,
   then score = Σ w_j·percentile_j / Σ w_j over the indicators the company disclosed.
   PCA needs a complete matrix: it uses indicators disclosed by ≥ 70% of rated companies, and a
   missing percentile is set to 50 (the peer middle) ONLY for estimating the weights, never for a
   company's own score.

Agreement between methods is measured on rated companies with Spearman's rank correlation, the
overlap of the top 10, and the mean absolute change in rank. A high agreement means the ranking is
robust to the weighting choice; low agreement shows which companies depend on it.

Why production keeps the configured weights (stated with the numbers in the comparison document):
PCA weights reward indicators that move TOGETHER, not indicators that MATTER — two correlated
emission metrics would dominate and an uncorrelated but material one (e.g. fatalities) would fade.
PCA weights also change whenever the sample changes, so scores would not be comparable year to
year. Equal weights are transparent but ignore materiality. The comparison is kept so a reader can
see how much the ranking depends on that choice.
"""
from __future__ import annotations

import copy

import numpy as np

from src.esg.scoring import indicator_scores, score_year

PCA_MIN_COVERAGE = 0.7


def equal_weight_method(method: dict) -> dict:
    m = copy.deepcopy(method)
    for ind in m["indicators"]:
        ind["weight"] = 1.0
    m["pillarWeights"] = {p: 1 / len(m["pillarWeights"]) for p in m["pillarWeights"]}
    return m


def _ranks(values: dict[str, float]) -> dict[str, float]:
    """Average ranks (1 = best), ties share the mean rank."""
    order = sorted(values, key=lambda s: -values[s])
    ranks: dict[str, float] = {}
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return ranks


def spearman(a: dict[str, float], b: dict[str, float]) -> float | None:
    common = sorted(set(a) & set(b))
    if len(common) < 3:
        return None
    ra, rb = _ranks({s: a[s] for s in common}), _ranks({s: b[s] for s in common})
    x = np.array([ra[s] for s in common])
    y = np.array([rb[s] for s in common])
    if x.std() == 0 or y.std() == 0:
        return None
    return float(np.corrcoef(x, y)[0, 1])


def top_overlap(a: dict[str, float], b: dict[str, float], k: int = 10) -> int:
    top = lambda d: {s for s, _ in sorted(d.items(), key=lambda t: (-t[1], t[0]))[:k]}  # noqa: E731
    return len(top(a) & top(b))


def mean_rank_shift(a: dict[str, float], b: dict[str, float]) -> float | None:
    common = set(a) & set(b)
    if not common:
        return None
    ra, rb = _ranks({s: a[s] for s in common}), _ranks({s: b[s] for s in common})
    return float(np.mean([abs(ra[s] - rb[s]) for s in common]))


def pca_weights(ind: dict[str, dict[str, float]], rated: list[str], keys: list[str]) -> dict:
    """ind: {key: {symbol: percentile}}. Returns {weights, eigenvalues, explained, retained, used, loadings}."""
    used = [k for k in keys if rated and sum(1 for s in rated if s in ind.get(k, {})) / len(rated) >= PCA_MIN_COVERAGE]
    # An indicator on which every company scores the same carries no information for PCA (zero variance).
    used = [k for k in used if np.std([ind[k].get(s, 50.0) for s in rated]) > 1e-9]
    if len(used) < 3 or len(rated) < 10:
        return {"weights": {}, "used": used, "eigenvalues": [], "explained": [], "retained": 0,
                "note": "Too few indicators or companies with complete enough data for PCA."}
    x = np.array([[ind[k].get(s, 50.0) for k in used] for s in rated], dtype=float)
    z = (x - x.mean(axis=0)) / x.std(axis=0, ddof=0)
    corr = np.corrcoef(z, rowvar=False)
    eigval, eigvec = np.linalg.eigh(corr)
    order = np.argsort(eigval)[::-1]
    eigval, eigvec = eigval[order], eigvec[:, order]
    explained = eigval / eigval.sum()
    retained = max(1, int(np.sum(eigval > 1.0)))
    w = (eigvec[:, :retained] ** 2 * explained[:retained]).sum(axis=1)
    w = w / w.sum()
    return {
        "used": used,
        "weights": {k: round(float(v), 4) for k, v in zip(used, w)},
        "eigenvalues": [round(float(v), 3) for v in eigval],
        "explained": [round(float(v), 4) for v in explained],
        "retained": retained,
        "loadings": {k: [round(float(v), 3) for v in eigvec[i, :retained]] for i, k in enumerate(used)},
        "imputation": "Missing percentile set to 50 (peer middle) for estimating weights only.",
    }


def pca_scores(ind: dict[str, dict[str, float]], weights: dict[str, float], symbols: list[str]) -> dict[str, float]:
    out = {}
    for s in symbols:
        used = [(w, ind[k][s]) for k, w in weights.items() if s in ind.get(k, {})]
        tw = sum(w for w, _ in used)
        if tw > 0:
            out[s] = sum(w * p for w, p in used) / tw
    return out


def compare_methods(companies: list[dict], method: dict, freshness: dict[str, float],
                    production: dict[str, dict]) -> tuple[dict[str, dict], dict]:
    """companies as passed to score_year (with `excluded`); production = score_year(...) output.
    Returns ({symbol: {weighted, equal, pca}}, comparison summary)."""
    equal = score_year(companies, equal_weight_method(method), freshness)
    scoring = [{**c, "indicators": {k: (None if k in (c.get("excluded") or ()) else v) for k, v in c["indicators"].items()}}
               for c in companies]
    ind, _ = indicator_scores(scoring, method)
    rated = sorted(s for s, v in production.items() if v["rated"])
    pca = pca_weights(ind, rated, [i["key"] for i in method["indicators"]])
    pca_s = pca_scores(ind, pca["weights"], rated) if pca["weights"] else {}

    series = {
        "weighted": {s: production[s]["esgScore"] for s in rated},
        "equal": {s: equal[s]["esgScore"] for s in rated if equal[s]["esgScore"] is not None},
        "pca": pca_s,
    }
    pairs = [("weighted", "equal"), ("weighted", "pca"), ("equal", "pca")]
    agreement = [{
        "a": a, "b": b,
        "spearman": None if spearman(series[a], series[b]) is None else round(spearman(series[a], series[b]), 3),
        "top10Overlap": top_overlap(series[a], series[b]) if series[a] and series[b] else None,
        "meanRankShift": None if mean_rank_shift(series[a], series[b]) is None else round(mean_rank_shift(series[a], series[b]), 1),
    } for a, b in pairs]
    pillar_of = {i["key"]: i["pillar"] for i in method["indicators"]}
    pillar_share = {}
    for k, w in pca["weights"].items():
        pillar_share[pillar_of[k]] = round(pillar_share.get(pillar_of[k], 0) + w, 3)
    total_conf = sum(i["weight"] for i in method["indicators"])
    summary = {
        "ratedCompanies": len(rated),
        "methods": {
            "weighted": {"label": "Configured weights (production)", "pillarWeights": method["pillarWeights"],
                         "indicatorWeights": {i["key"]: round(i["weight"] / total_conf, 4) for i in method["indicators"]}},
            "equal": {"label": "Equal weights (baseline)", "pillarWeights": equal_weight_method(method)["pillarWeights"]},
            "pca": {"label": "PCA-derived weights", **{k: v for k, v in pca.items()}, "pillarShare": pillar_share},
        },
        "agreement": agreement,
        "selected": "weighted",
        "selectionReason": (
            "The configured weights stay in production. They follow documented materiality choices and stay fixed from "
            "year to year, so scores are comparable over time. PCA weights reward indicators that move together rather "
            "than indicators that matter, and they change with the sample. Equal weights ignore materiality. The agreement "
            "figures show how much the ranking depends on this choice."),
    }
    per_company = {s: {"weighted": production[s]["esgScore"],
                       "equal": equal[s]["esgScore"],
                       "pca": None if s not in pca_s else round(pca_s[s], 1)} for s in production}
    return per_company, summary
