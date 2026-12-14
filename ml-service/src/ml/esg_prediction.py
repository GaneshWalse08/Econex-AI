"""Module 4: ESG prediction for companies without a BRSR filing.

Two questions, both answered only from data every listed company has (financial statements,
sector, market behaviour, ownership); no BRSR number is a feature (that would leak the answer):
  1. ESG scores (overall, E, S, G): can the BRSR-based score be estimated?
  2. Environmental footprint (Scope 1+2 emissions, energy, water): can the size of a company's
     footprint be estimated? Modelled on a log10 scale, because footprints span many orders of
     magnitude; errors are therefore "times too high / too low".
The 115 companies with an official FY26 filing are the labelled set; the result for the others is
an ESTIMATE, never a rating or a reported figure.

Evaluation: 5-fold cross-validation repeated 5 times (25 test folds). Hyper-parameters are tuned
by an inner 3-fold search inside each training fold (nested CV); clipping / imputation / scaling
are fitted inside the training fold only (sklearn Pipeline). Two baselines: the overall median and
the sector median. A learned model (ridge linear regression, random forest, XGBoost) is used for
estimates only if it beats BOTH baselines (paired Wilcoxon p < 0.05 and lower MAE in at least 4 of
5 repeats); otherwise the better baseline is used and the page says so.

CLI:  python -m src.ml.esg_prediction train [--no-db]
"""
from __future__ import annotations

import argparse
import json
import logging
import math
import sys
from collections import Counter
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from src.ml.common import artifacts_dir, mlflow_log, now, register, save_evaluations

log = logging.getLogger("esg_prediction")
VERSION = "esgpred-v1.1"
FISCAL_YEAR = "FY26"
FY_END = pd.Timestamp("2026-03-31")
TARGETS = {
    "esgScore": {"label": "Overall ESG score", "kind": "score", "unit": "points (0–100)"},
    "E": {"label": "Environment pillar", "kind": "score", "unit": "points (0–100)"},
    "S": {"label": "Social pillar", "kind": "score", "unit": "points (0–100)"},
    "G": {"label": "Governance pillar", "kind": "score", "unit": "points (0–100)"},
    "emissions": {"label": "Scope 1 + 2 emissions", "kind": "log_amount", "unit": "tCO2e"},
    "energy": {"label": "Total energy used", "kind": "log_amount", "unit": "GJ"},
    "water": {"label": "Water withdrawn", "kind": "log_amount", "unit": "kL"},
}
# Footprint ≈ scale × how asset-heavy the business is (decided before looking at results), so the
# footprint models get only size and asset-intensity inputs plus sector; scores get all inputs.
FOOTPRINT_FEATURES = ["logRevenue", "logAssets", "logMarketCap", "fixedAssetShare", "capexIntensity"]
NUMERIC = ["logRevenue", "logAssets", "logMarketCap", "roe", "operatingMargin", "netMargin", "debtToEquity",
           "currentRatio", "revenueGrowth", "revenueCagr3y", "pb", "dividendPayout", "capexIntensity",
           "fixedAssetShare", "institutionsPct", "insidersPct", "vol1y", "beta1y", "ret1y"]
FEATURE_LABELS = {
    "logRevenue": "Company size (revenue)", "logAssets": "Company size (total assets)", "logMarketCap": "Market value",
    "roe": "Return on equity", "operatingMargin": "Operating margin", "netMargin": "Net profit margin",
    "debtToEquity": "Debt to equity", "currentRatio": "Current ratio", "revenueGrowth": "Revenue growth (1 year)",
    "revenueCagr3y": "Revenue growth (3 years)", "pb": "Price to book", "dividendPayout": "Dividend payout",
    "capexIntensity": "Capital spending ÷ revenue", "fixedAssetShare": "Fixed assets ÷ total assets",
    "institutionsPct": "Shares held by institutions", "insidersPct": "Shares held by promoters/insiders",
    "vol1y": "Share price volatility (1 year)", "beta1y": "Beta vs NIFTY 50 (1 year)", "ret1y": "Share price return (1 year)",
}
MAX_MISSING_SHARE = 0.4   # a company missing more than 40% of the features is not estimated
MIN_SECTOR_PEERS = 3      # fewer rated peers in the sector → flagged "few peers"
INTERVAL_LEVEL = 0.8


# ---------------------------------------------------------------- features
def _log(v):
    return math.log(v) if v is not None and v > 0 else None


def _ratio(a, b):
    return a / b if a is not None and b not in (None, 0) else None


def market_features(close: pd.Series, index_close: pd.Series) -> dict:
    """One year of daily data ending at the fiscal year end (same period as the ESG data)."""
    c = close[(close.index > FY_END - pd.Timedelta(days=366)) & (close.index <= FY_END)].dropna()
    if len(c) < 150:
        return {"vol1y": None, "beta1y": None, "ret1y": None}
    r = np.log(c).diff().dropna()
    i = np.log(index_close.reindex(c.index).ffill()).diff().dropna()
    both = pd.concat([r, i], axis=1, join="inner").dropna()
    beta = float(np.cov(both.iloc[:, 0], both.iloc[:, 1])[0, 1] / np.var(both.iloc[:, 1], ddof=1)) if len(both) > 100 else None
    return {"vol1y": float(r.std(ddof=1) * math.sqrt(252)), "beta1y": beta, "ret1y": float(c.iloc[-1] / c.iloc[0] - 1)}


def build_features(db) -> pd.DataFrame:
    from src.market.prices import load_prices
    from src.market.universe import load_universe
    from src.core.config import SERVICE_ROOT
    uni = load_universe(SERVICE_ROOT / "config" / "universe.json")
    fund = {d["symbol"]: d for d in db["financialfundamentals"].find({"isLatest": True})}
    idx = load_prices(db, "^NSEI")
    idx_close = idx["adjClose"].fillna(idx["close"]) if not idx.empty else pd.Series(dtype=float)
    rows = []
    for s in uni.stocks:
        f = fund.get(s.symbol, {})
        ratios, raw, holders = f.get("ratios") or {}, f.get("raw") or {}, f.get("holders") or {}
        px = load_prices(db, s.symbol, since=datetime(2025, 3, 1, tzinfo=timezone.utc))
        close = px["adjClose"].fillna(px["close"]) if not px.empty else pd.Series(dtype=float)
        raw_close = px["close"] if not px.empty else pd.Series(dtype=float)
        at_fy = raw_close[raw_close.index <= FY_END]
        mcap = at_fy.iloc[-1] * raw["sharesOutstanding"] if len(at_fy) and raw.get("sharesOutstanding") else None
        capex = abs(raw["capex"]) if raw.get("capex") is not None else None
        rows.append({"symbol": s.symbol, "sector": s.sector, "fundamentalsYear": f.get("fiscalYear"),
                     "logRevenue": _log(raw.get("revenue")), "logAssets": _log(raw.get("totalAssets")), "logMarketCap": _log(mcap),
                     "roe": ratios.get("roe"), "operatingMargin": ratios.get("operatingMargin"), "netMargin": ratios.get("netMargin"),
                     "debtToEquity": ratios.get("debtToEquity"), "currentRatio": ratios.get("currentRatio"),
                     "revenueGrowth": ratios.get("revenueGrowth"), "revenueCagr3y": ratios.get("revenueCagr3y"),
                     "pb": ratios.get("pb"), "dividendPayout": ratios.get("dividendPayout"),
                     "capexIntensity": _ratio(capex, raw.get("revenue")), "fixedAssetShare": _ratio(raw.get("netPPE"), raw.get("totalAssets")),
                     "institutionsPct": holders.get("institutionsPct"), "insidersPct": holders.get("insidersPct"),
                     **market_features(close, idx_close)})
    df = pd.DataFrame(rows).set_index("symbol")
    df[NUMERIC] = df[NUMERIC].astype(float)
    return df


def _log10_positive(v):
    """Footprints are modelled as log10; a reported zero cannot be logged and is left out (counted)."""
    return math.log10(v) if v is not None and v > 0 else None


def load_targets(db) -> pd.DataFrame:
    out = {}
    for d in db["esgscores"].find({"isLatest": True, "rated": True}):
        p = d.get("pillars") or {}
        out[d["symbol"]] = {"esgScore": d.get("esgScore"), "fiscalYear": d.get("fiscalYear"),
                            **{k: (p.get(k) or {}).get("adjusted") for k in ("E", "S", "G")}}
    for d in db["esgmetrics"].find({"symbol": {"$in": list(out)}}):
        if d.get("fiscalYear") != out[d["symbol"]]["fiscalYear"]:
            continue  # the same year as the score
        raw = d.get("raw") or {}
        s1, s2 = raw.get("scope1Emissions"), raw.get("scope2Emissions")
        out[d["symbol"]].update({"emissions": _log10_positive(s1 + s2) if s1 is not None and s2 is not None else None,
                                 "energy": _log10_positive(raw.get("energyTotal")),
                                 "water": _log10_positive(raw.get("waterWithdrawal"))})
    return pd.DataFrame.from_dict(out, orient="index")


# ---------------------------------------------------------------- models
try:  # scikit-learn is a training dependency; the module still imports without it
    from sklearn.base import BaseEstimator, RegressorMixin, TransformerMixin
except ImportError:  # pragma: no cover
    BaseEstimator = RegressorMixin = TransformerMixin = object


class Clip(BaseEstimator, TransformerMixin):
    """Winsorises each column at the 2nd/98th percentile of the TRAINING fold."""
    def fit(self, X, y=None):
        a = np.asarray(X, dtype=float)
        self.lo_, self.hi_ = np.nanpercentile(a, 2, axis=0), np.nanpercentile(a, 98, axis=0)
        return self

    def transform(self, X):
        return np.clip(np.asarray(X, dtype=float), self.lo_, self.hi_)

    def get_feature_names_out(self, input_features=None):
        return np.asarray(input_features)


class SectorMedian(BaseEstimator, RegressorMixin):
    """Baseline: the median score of rated companies in the same sector (all-company median when the
    sector has fewer than 2 rated companies in the training fold)."""
    def fit(self, X, y):
        d = pd.DataFrame({"sector": X["sector"].values, "y": np.asarray(y)})
        counts = d.groupby("sector")["y"].count()
        self.med_ = d.groupby("sector")["y"].median()[counts >= 2].to_dict()
        self.all_ = float(d["y"].median())
        return self

    def predict(self, X):
        return np.array([self.med_.get(s, self.all_) for s in X["sector"]])


class OverallMedian(BaseEstimator, RegressorMixin):
    """Baseline: every company gets the median of the training fold."""
    def fit(self, X, y):
        self.med_ = float(np.median(np.asarray(y)))
        return self

    def predict(self, X):
        return np.full(len(X), self.med_)


def _prep(scale: bool, numeric: list[str]):
    from sklearn.compose import ColumnTransformer
    from sklearn.impute import SimpleImputer
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import OneHotEncoder, StandardScaler
    num = [("clip", Clip()), ("impute", SimpleImputer(strategy="median", add_indicator=True))]
    if scale:
        num.append(("scale", StandardScaler()))
    return ColumnTransformer([("num", Pipeline(num), numeric),
                              ("sector", OneHotEncoder(handle_unknown="ignore", min_frequency=3, sparse_output=False), ["sector"])],
                             verbose_feature_names_out=False)


def make_models(seed: int = 42, numeric: list[str] | None = None) -> dict:
    """Each learned model is a grid search over a small, pre-declared grid (inner 3-fold CV), so
    tuning happens inside the training data only. Single-threaded: folds run in parallel instead."""
    from sklearn.ensemble import RandomForestRegressor
    from sklearn.linear_model import Ridge
    from sklearn.model_selection import GridSearchCV, KFold
    from sklearn.pipeline import Pipeline
    from xgboost import XGBRegressor
    numeric = numeric or NUMERIC
    inner = KFold(3, shuffle=True, random_state=seed)
    lr = GridSearchCV(Pipeline([("prep", _prep(True, numeric)), ("model", Ridge())]),
                      {"model__alpha": [1.0, 10.0, 30.0, 100.0]}, cv=inner, scoring="neg_mean_absolute_error")
    rf = GridSearchCV(Pipeline([("prep", _prep(False, numeric)), ("model", RandomForestRegressor(
                          n_estimators=300, max_features=0.5, random_state=seed, n_jobs=1))]),
                      {"model__min_samples_leaf": [2, 5]}, cv=inner, scoring="neg_mean_absolute_error")
    xgb = GridSearchCV(Pipeline([("prep", _prep(False, numeric)), ("model", XGBRegressor(
                           learning_rate=0.05, subsample=0.8, colsample_bytree=0.8, min_child_weight=3,
                           reg_lambda=1.0, random_state=seed, n_jobs=1, verbosity=0))]),
                       {"model__max_depth": [2, 3], "model__n_estimators": [150, 300]}, cv=inner,
                       scoring="neg_mean_absolute_error")
    return {"overall_median": OverallMedian(), "sector_median": SectorMedian(), "linear": lr, "random_forest": rf, "xgboost": xgb}


MODEL_LABELS = {"overall_median": "Overall median (baseline)", "sector_median": "Sector median (baseline)",
                "linear": "Linear regression (ridge)", "random_forest": "Random forest", "xgboost": "XGBoost"}
BASELINES = ("overall_median", "sector_median")
LEARNED = ("linear", "random_forest", "xgboost")


# ---------------------------------------------------------------- evaluation
def _metrics(y: np.ndarray, p: np.ndarray, kind: str = "score") -> dict:
    """'close' = share of companies within 10 points (scores) or within a factor of 2 (footprints)."""
    from scipy.stats import spearmanr
    err = p - y
    ss_tot = float(((y - y.mean()) ** 2).sum())
    tol = 10 if kind == "score" else math.log10(2)
    return {"mae": float(np.abs(err).mean()), "rmse": float(np.sqrt((err ** 2).mean())),
            "r2": float(1 - (err ** 2).sum() / ss_tot) if ss_tot else None,
            "spearman": float(spearmanr(y, p).statistic), "close": float((np.abs(err) <= tol).mean())}


def _fit_fold(models: dict, X: pd.DataFrame, y: pd.Series, tr, te) -> dict:
    from sklearn.base import clone
    res = {}
    for name, est in models.items():
        m = clone(est).fit(X.iloc[tr], y.iloc[tr])
        res[name] = (m.predict(X.iloc[te]), getattr(m, "best_params_", None))
    return res


def cross_validate(X: pd.DataFrame, y: pd.Series, kind: str = "score", repeats: int = 5, folds: int = 5, seed: int = 42,
                   numeric: list[str] | None = None) -> dict:
    """{model: {"oof": n×repeats array, "byRepeat": [metrics], "params": [best params per fold]}}."""
    from joblib import Parallel, delayed
    from sklearn.model_selection import RepeatedKFold
    models = make_models(seed, numeric)
    n = len(y)
    out = {m: {"oof": np.full((n, repeats), np.nan), "params": []} for m in models}
    splits = list(RepeatedKFold(n_splits=folds, n_repeats=repeats, random_state=seed).split(X))
    fold_results = Parallel(n_jobs=-1)(delayed(_fit_fold)(models, X, y, tr, te) for tr, te in splits)
    for k, ((tr, te), res) in enumerate(zip(splits, fold_results)):
        rep = k // folds
        for name, (pred, params) in res.items():
            out[name]["oof"][te, rep] = pred
            if params:
                out[name]["params"].append(params)
    yv = y.to_numpy()
    for name, r in out.items():
        r["byRepeat"] = [_metrics(yv, r["oof"][:, j], kind) for j in range(repeats)]
    return out


def summarise(cv: dict, y: pd.Series) -> dict:
    from scipy.stats import wilcoxon
    yv = y.to_numpy()
    base = {b: (np.abs(np.nanmean(cv[b]["oof"], axis=1) - yv), [m["mae"] for m in cv[b]["byRepeat"]]) for b in BASELINES}
    out = {}
    for name, r in cv.items():
        agg = {k: {"mean": float(np.mean([m[k] for m in r["byRepeat"]])), "std": float(np.std([m[k] for m in r["byRepeat"]]))}
               for k in ("mae", "rmse", "r2", "spearman", "close")}
        err = np.abs(np.nanmean(r["oof"], axis=1) - yv)
        if name in BASELINES:
            vs = None
        else:
            vs = {}
            for b, (b_err, b_rep) in base.items():
                p = float(wilcoxon(err, b_err, alternative="less").pvalue) if np.any(err != b_err) else 1.0
                vs[b] = {"wilcoxonP": p, "repeatsBetter": int(sum(a["mae"] < x for a, x in zip(r["byRepeat"], b_rep))),
                         "maeImprovement": float(np.mean(b_rep) - agg["mae"]["mean"])}
        params = {}
        for prm in r["params"]:
            for k2, v2 in prm.items():
                params.setdefault(k2.replace("model__", ""), []).append(v2)
        out[name] = {"metrics": agg, "vsBaseline": vs,
                     "chosenParams": {k2: max(set(v2), key=v2.count) for k2, v2 in params.items()}}
    return out


def choose(summary: dict) -> tuple[str, bool, str]:
    """(best learned model by mean MAE, whether it beats BOTH baselines, model used for estimates).
    Beating a baseline = Wilcoxon p < 0.05 and lower MAE in at least 4 of 5 repeats."""
    best = min(LEARNED, key=lambda m: summary[m]["metrics"]["mae"]["mean"])
    vs = summary[best]["vsBaseline"]
    beats = all(vs[b]["wilcoxonP"] < 0.05 and vs[b]["repeatsBetter"] >= 4 for b in BASELINES)
    used = best if beats else min(BASELINES, key=lambda b: summary[b]["metrics"]["mae"]["mean"])
    return best, beats, used


# ---------------------------------------------------------------- explanation + prediction
def _transformed_names(model) -> list[str]:
    pipe = model.best_estimator_ if hasattr(model, "best_estimator_") else model
    return list(pipe.named_steps["prep"].get_feature_names_out())


def _pretty(name: str) -> str:
    if name.startswith("missingindicator_"):
        return f"{FEATURE_LABELS.get(name[17:], name[17:])} not available"
    if name.startswith("sector_"):
        return "Sector: one of the smaller sectors" if name.endswith("infrequent_sklearn") else f"Sector: {name[7:]}"
    return FEATURE_LABELS.get(name, name)


def drivers(model, X: pd.DataFrame, top: int = 5) -> list[list[dict]]:
    """Per-company contributions (points of score vs the average company): XGBoost's built-in
    TreeSHAP or the linear model's coefficient × centred value. Random forest has none."""
    pipe = model.best_estimator_ if hasattr(model, "best_estimator_") else model
    if not hasattr(pipe, "named_steps"):
        return [[] for _ in range(len(X))]
    est = pipe.named_steps.get("model")
    Z = pipe.named_steps["prep"].transform(X)
    names = _transformed_names(model)
    if est.__class__.__name__ == "XGBRegressor":
        import xgboost as xgb
        contrib = est.get_booster().predict(xgb.DMatrix(np.asarray(Z, dtype=float)), pred_contribs=True)[:, :-1]
    elif hasattr(est, "coef_"):
        contrib = (np.asarray(Z, dtype=float)) * est.coef_  # features are standardised: centred at the mean
    else:
        return [[] for _ in range(len(X))]
    out = []
    for row in contrib:
        order = np.argsort(-np.abs(row))[:top]
        out.append([{"feature": names[i], "label": _pretty(names[i]), "points": round(float(row[i]), 2)} for i in order if abs(row[i]) >= 0.05])
    return out


def permutation_importance_cv(model_name: str, X: pd.DataFrame, y: pd.Series, seed: int = 42,
                              numeric: list[str] | None = None) -> list[dict]:
    """Average drop in MAE when one ORIGINAL feature is shuffled, measured on held-out folds."""
    from sklearn.base import clone
    from sklearn.inspection import permutation_importance
    from sklearn.model_selection import KFold
    numeric = numeric or NUMERIC
    est = make_models(seed, numeric)[model_name]
    cols = numeric + ["sector"]
    acc = np.zeros(len(cols))
    for tr, te in KFold(5, shuffle=True, random_state=seed).split(X):
        m = clone(est).fit(X.iloc[tr], y.iloc[tr])
        r = permutation_importance(m, X.iloc[te][cols], y.iloc[te], scoring="neg_mean_absolute_error",
                                   n_repeats=10, random_state=seed)
        acc += r.importances_mean
    acc /= 5
    order = np.argsort(-acc)
    return [{"feature": cols[i], "label": "Sector" if cols[i] == "sector" else FEATURE_LABELS[cols[i]],
             "maeIncrease": round(float(acc[i]), 3)} for i in order]


def interval_halfwidth(oof: np.ndarray, y: np.ndarray, level: float = INTERVAL_LEVEL) -> float:
    """Half-width h such that `level` of out-of-fold errors were within ±h (all repeats pooled)."""
    err = np.abs(oof - y[:, None]).ravel()
    return float(np.quantile(err[~np.isnan(err)], level))


# ---------------------------------------------------------------- job
def _sig(v: float, digits: int = 3) -> float:
    return float(f"{v:.{digits}g}")


def _present(kind: str, v: float) -> float:
    """Model scale → what the page shows: points for scores, the amount itself for footprints."""
    return round(float(np.clip(v, 0, 100)), 1) if kind == "score" else _sig(10 ** v)


def train(db, write_db: bool = True) -> dict:
    from sklearn.base import clone
    feats = build_features(db)
    targets = load_targets(db)
    labelled = feats.join(targets, how="inner")
    log.info("features: %d companies, %d with an official filing, %d without", len(feats), len(labelled), len(feats) - len(labelled))
    feats["missingShare"] = feats[NUMERIC].isna().mean(axis=1)
    peers = labelled.groupby("sector").size().to_dict()

    results, evaluations, fitted = {}, [], {}
    for target, spec in TARGETS.items():
        kind, label = spec["kind"], spec["label"]
        numeric = NUMERIC if kind == "score" else FOOTPRINT_FEATURES
        data = labelled[labelled[target].notna()]
        X, y = data[numeric + ["sector"]], data[target].astype(float)
        log.info("%s: n=%d, cross-validating 5 models (5×5 nested CV)…", target, len(y))
        cv = cross_validate(X, y, kind, numeric=numeric)
        summ = summarise(cv, y)
        best, beats, used = choose(summ)
        final = clone(make_models(numeric=numeric)[used]).fit(X, y)
        importance = permutation_importance_cv(best, X, y, numeric=numeric)
        half = interval_halfwidth(cv[used]["oof"], y.to_numpy())
        fitted[target] = {"kind": kind, "numeric": numeric, "model": used, "best": best, "final": final, "half": half, "beats": beats,
                          "oof": dict(zip(data.index, np.nanmean(cv[used]["oof"], axis=1))), "actual": dict(zip(data.index, y))}
        best_base = min(BASELINES, key=lambda b: summ[b]["metrics"]["mae"]["mean"])
        results[target] = {**spec, "n": int(len(y)), "bestLearned": best, "usedForEstimates": used, "beatsBaselines": beats,
                           "intervalHalfWidth": half, "summary": summ, "importance": importance}
        metrics_flat = {f"{m}_{k}": v["metrics"][k]["mean"] for m, v in summ.items() for k in ("mae", "rmse", "r2", "spearman", "close")}
        run_id = mlflow_log("econex-m4-esg-prediction", f"{target}-{VERSION}",
                            {"target": target, "kind": kind, "n": len(y), "cv": "RepeatedKFold 5x5, inner 3-fold grid",
                             "features": numeric + ["sector"], "bestLearned": best, "usedForEstimates": used, "version": VERSION},
                            metrics_flat, tags={"module": "M4"})
        for m, v in summ.items():
            evaluations.append({"module": "M4", "task": "esg_prediction", "target": target, "targetLabel": label,
                                "targetKind": kind, "unit": spec["unit"], "model": m, "modelLabel": MODEL_LABELS[m],
                                "isBaseline": m in BASELINES, "version": VERSION, "n": int(len(y)),
                                "evaluation": "5-fold cross-validation × 5 repeats; hyper-parameters tuned inside each training fold",
                                "metrics": v["metrics"], "vsBaselines": v["vsBaseline"], "params": v["chosenParams"],
                                "bestLearned": m == best, "beatsBaselines": beats if m == best else None,
                                "usedForEstimates": m == used, "importance": importance if m == best else None,
                                "intervalHalfWidth": half if m == used else None, "mlflowRunId": run_id, "trainedAt": now()})
        register(f"esg-prediction-{target}", VERSION, f"ESG prediction: {label}",
                 {"mae": summ[best]["metrics"]["mae"]["mean"], "r2": summ[best]["metrics"]["r2"]["mean"],
                  "best_baseline_mae": summ[best_base]["metrics"]["mae"]["mean"]}, run_id,
                 stage="production" if beats else "experimental")
        log.info("%s: best learned %s MAE %.3f R² %.3f | best baseline %s MAE %.3f | beats both: %s → estimates use %s",
                 target, best, summ[best]["metrics"]["mae"]["mean"], summ[best]["metrics"]["r2"]["mean"], best_base,
                 summ[best_base]["metrics"]["mae"]["mean"], beats, used)

    docs = []
    for sym, row in feats.iterrows():
        filed = sym in targets.index
        flags = []
        if row["missingShare"] > MAX_MISSING_SHARE:
            flags.append("insufficient_data")
        if peers.get(row["sector"], 0) < MIN_SECTOR_PEERS:
            flags.append("few_sector_peers")
        preds = {}
        for target, fit in fitted.items():
            kind = fit["kind"]
            actual = fit["actual"].get(sym)
            if actual is not None:
                oof = fit["oof"][sym]
                preds[target] = {"kind": "out_of_fold_check", "predicted": _present(kind, oof), "actual": _present(kind, actual),
                                 "error": round(float(oof - actual), 1) if kind == "score" else None,
                                 "factor": _sig(10 ** (oof - actual), 2) if kind != "score" else None, "model": fit["model"]}
                continue
            if fit["model"] == "overall_median":
                # the same number for every company would look like information; it is not
                preds[target] = {"kind": "not_estimated", "reason": "not predictable: in testing, no model did better than "
                                 "giving every company the median, so no company-specific estimate is shown"}
                continue
            if "insufficient_data" in flags:
                preds[target] = {"kind": "not_estimated", "reason": "more than 40% of the financial inputs are missing"}
                continue
            X1 = feats.loc[[sym], fit["numeric"] + ["sector"]]
            p = float(fit["final"].predict(X1)[0])
            preds[target] = {"kind": "estimate", "predicted": _present(kind, p), "low": _present(kind, p - fit["half"]),
                             "high": _present(kind, p + fit["half"]), "model": fit["model"], "beatsBaselines": fit["beats"],
                             "reason": "not reported in its filing" if filed else "no BRSR filing in ECONEX",
                             "method": "sector median" if fit["model"] == "sector_median" else MODEL_LABELS[fit["model"]],
                             "drivers": drivers(fit["final"], X1)[0]}
        docs.append({"symbol": sym, "sector": row["sector"], "fiscalYear": FISCAL_YEAR, "hasFiling": filed,
                     "featureCoverage": round(1 - float(row["missingShare"]), 3), "sectorPeers": int(peers.get(row["sector"], 0)),
                     "flags": flags, "predictions": preds, "version": VERSION, "intervalLevel": INTERVAL_LEVEL,
                     "computedAt": now(), "isLatest": True})

    path = artifacts_dir() / "esg_prediction"
    path.mkdir(exist_ok=True)
    import joblib
    for target, fit in fitted.items():
        joblib.dump(fit["final"], path / f"{target}.joblib")
    (path / "results.json").write_text(json.dumps(results, indent=2, default=str), encoding="utf-8")

    if write_db:
        from pymongo import ReplaceOne
        db["modelevaluations"].delete_many({"module": "M4", "version": {"$ne": VERSION}})
        save_evaluations(db, evaluations)
        db["esgpredictions"].create_index([("symbol", 1), ("version", 1)], unique=True)
        db["esgpredictions"].create_index([("isLatest", 1), ("hasFiling", 1)])
        db["esgpredictions"].delete_many({"version": {"$ne": VERSION}})
        db["esgpredictions"].bulk_write([ReplaceOne({"symbol": d["symbol"], "version": VERSION}, d, upsert=True) for d in docs])
    est = Counter(t for d in docs for t, p in d["predictions"].items() if p["kind"] == "estimate")
    return {"targets": {t: {k: r[k] for k in ("n", "bestLearned", "usedForEstimates", "beatsBaselines", "intervalHalfWidth")}
                        for t, r in results.items()}, "estimatesByTarget": dict(est)}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    for noisy in ("httpx", "huggingface_hub", "sentence_transformers", "urllib3"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Module 4: ESG prediction (LR / RF / XGBoost vs sector baseline)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("train")
    t.add_argument("--no-db", action="store_true", help="evaluate and save artifacts, but do not write MongoDB")
    args = ap.parse_args()
    from src.core.db import get_db
    log.info("result: %s", json.dumps(train(get_db(), not args.no_db), default=str))


if __name__ == "__main__":
    main()
