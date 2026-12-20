"""Module 5 training and evaluation: claim detection, greenwashing classification, retrieval.

  python -m src.ml.greenwashing.train claims       # keyword / LR / SVM / DistilBERT on ClimateBERT splits (+ tweets out-of-domain)
  python -m src.ml.greenwashing.train greenwashing # keyword / LR / SVM / DistilBERT, grouped 5-fold CV × 3 repeats on EmeraldData
  python -m src.ml.greenwashing.train retrieval    # BM25 vs Sentence-Transformers vs hybrid on BRSR text
  python -m src.ml.greenwashing.train all [--no-db] [--quick]

Model selection never looks at test data: claim models are chosen on the validation split,
greenwashing models on cross-validated F1. Test numbers are reported, not used for choosing.
"""
from __future__ import annotations

import argparse
import json
import logging
import re
import sys

import numpy as np
import pandas as pd

from src.core.config import SERVICE_ROOT
from src.ml.common import artifacts_dir, mlflow_log, now, register, save_evaluations

log = logging.getLogger("greenwashing")
VERSION = "gw-v1.0"
DATA = SERVICE_ROOT / "data" / "processed" / "greenwashing"
LABELS = {"keyword": "Keyword rules (baseline)", "logistic_regression": "Logistic regression (TF-IDF)",
          "svm": "Linear SVM (TF-IDF)", "distilbert": "DistilBERT (fine-tuned)",
          "bm25": "BM25 (keyword search)", "sentence_transformer": "Sentence-Transformers (meaning search)",
          "hybrid": "Hybrid (BM25 + Sentence-Transformers)"}

ENV_WORDS = re.compile(r"\b(environment\w*|emission\w*|carbon|co2|ghg|greenhouse|climate|renewable\w*|solar|wind|energy|"
                       r"water|waste|recycl\w*|sustainab\w*|green|eco[- ]?friendly|biodiversity|pollut\w*|net[- ]?zero|"
                       r"decarboni\w*|circular|plastic\w*|forest\w*|tree\w*)\b", re.I)
VAGUE_WORDS = re.compile(r"\b(eco[- ]?friendly|green(er)?|sustainabl[ey]|environment(ally)?[- ]friendly|clean(er)?|natural|"
                         r"responsibl[ey]|committed|commitment|strive|endeavou?r|aim(s|ing)? to|aspire|carbon[- ]neutral|"
                         r"net[- ]?zero|climate[- ]positive|planet)\b", re.I)
HAS_NUMBER = re.compile(r"\d")


class KeywordClaim:
    """Baseline for claim detection: an environmental keyword anywhere in the sentence."""
    def fit(self, X, y=None):
        return self

    def predict_proba(self, X):
        p = np.array([1.0 if ENV_WORDS.search(t) else 0.0 for t in X])
        return np.c_[1 - p, p]


class KeywordGreenwash:
    """Baseline for greenwashing: vague green wording and no number at all."""
    def fit(self, X, y=None):
        return self

    def predict_proba(self, X):
        p = np.array([1.0 if VAGUE_WORDS.search(t) and not HAS_NUMBER.search(t) else 0.0 for t in X])
        return np.c_[1 - p, p]


def tfidf_lr(C: float = 1.0):
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import Pipeline
    return Pipeline([("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=50000)),
                     ("clf", LogisticRegression(C=C, max_iter=3000, class_weight="balanced"))])


def tfidf_svm(C: float = 1.0):
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.pipeline import Pipeline
    from sklearn.svm import LinearSVC
    # sigmoid calibration (5-fold, inside the training data) turns SVM margins into probabilities
    return Pipeline([("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=50000)),
                     ("clf", CalibratedClassifierCV(LinearSVC(C=C, class_weight="balanced"), cv=5, method="sigmoid"))])


def metrics(y, prob, threshold: float = 0.5) -> dict:
    from sklearn.metrics import accuracy_score, average_precision_score, f1_score, precision_score, recall_score
    y = np.asarray(y)
    pred = (np.asarray(prob) >= threshold).astype(int)
    return {"f1": float(f1_score(y, pred, zero_division=0)), "precision": float(precision_score(y, pred, zero_division=0)),
            "recall": float(recall_score(y, pred, zero_division=0)), "accuracy": float(accuracy_score(y, pred)),
            "macroF1": float(f1_score(y, pred, average="macro", zero_division=0)),
            "prAuc": float(average_precision_score(y, prob)) if len(set(y)) > 1 else None, "n": int(len(y))}


def mcnemar(y, a, b) -> float | None:
    """Exact McNemar p-value: do two classifiers make different errors on the same items?"""
    from scipy.stats import binomtest
    y, a, b = np.asarray(y), np.asarray(a), np.asarray(b)
    n01 = int(((a == y) & (b != y)).sum())
    n10 = int(((a != y) & (b == y)).sum())
    return float(binomtest(n01, n01 + n10, 0.5).pvalue) if n01 + n10 else None


def _tune(make, X, y, Xv, yv, grid=(0.3, 1.0, 3.0, 10.0)):
    best = None
    for C in grid:
        m = make(C).fit(X, y)
        f = metrics(yv, m.predict_proba(Xv)[:, 1])["f1"]
        if best is None or f > best[0]:
            best = (f, C, m)
    return best


# ---------------------------------------------------------------- 1. claim detection
def train_claims(write_db: bool, quick: bool = False) -> dict:
    df = pd.read_csv(DATA / "environmental_claim_detection.csv", dtype={"label": int})
    cb = df[df["source"] == "climatebert_env_claims"]
    tr, va, te = (cb[cb["split"] == s] for s in ("train", "validation", "test"))
    ood = df[df["source"] == "green_claims_zenodo"]
    log.info("claims: train %d, validation %d, test %d, out-of-domain tweets %d", len(tr), len(va), len(te), len(ood))
    Xtr, ytr, Xva, yva = tr["text"].tolist(), tr["label"].to_numpy(), va["text"].tolist(), va["label"].to_numpy()
    models, val, params = {}, {}, {}
    models["keyword"] = KeywordClaim()
    _, C_lr, models["logistic_regression"] = _tune(tfidf_lr, Xtr, ytr, Xva, yva)
    _, C_svm, models["svm"] = _tune(tfidf_svm, Xtr, ytr, Xva, yva)
    params.update({"logistic_regression": {"C": C_lr}, "svm": {"C": C_svm}})

    from src.ml.greenwashing.transformer import DistilBertClassifier
    seeds = [0] if quick else [0, 1, 2]
    bert_runs = []
    for seed in seeds:
        log.info("  DistilBERT seed %d…", seed)
        m = DistilBertClassifier(epochs=1 if quick else 3, seed=seed).fit(Xtr, ytr.tolist(), Xva, yva.tolist(), log=log)
        bert_runs.append({"seed": seed, "model": m, "val": metrics(yva, m.predict_proba(Xva)),
                          "test": metrics(te["label"], m.predict_proba(te["text"].tolist())),
                          "ood": metrics(ood["label"], m.predict_proba(ood["text"].tolist())), "epoch": m.best_epoch})
    best_bert = max(bert_runs, key=lambda r: r["val"]["f1"])
    models["distilbert"] = best_bert["model"]
    params["distilbert"] = {"seeds": seeds, "epochsChosenOnValidation": [r["epoch"] for r in bert_runs], "lr": 5e-5, "maxLen": 128}

    results = {}
    for name, m in models.items():
        if name == "distilbert":
            agg = {split: {k: {"mean": float(np.mean([r[split][k] for r in bert_runs if r[split][k] is not None])),
                               "std": float(np.std([r[split][k] for r in bert_runs if r[split][k] is not None]))}
                           for k in ("f1", "precision", "recall", "accuracy", "macroF1", "prAuc")} | {"n": bert_runs[0][split]["n"]}
                   for split in ("val", "test", "ood")}
            results[name] = {"validation": agg["val"], "test": agg["test"], "outOfDomain": agg["ood"],
                             "predTest": (m.predict_proba(te["text"].tolist()) >= 0.5).astype(int)}
        else:
            results[name] = {"validation": metrics(yva, m.predict_proba(Xva)[:, 1]),
                             "test": metrics(te["label"], m.predict_proba(te["text"].tolist())[:, 1]),
                             "outOfDomain": metrics(ood["label"], m.predict_proba(ood["text"].tolist())[:, 1]),
                             "predTest": (m.predict_proba(te["text"].tolist())[:, 1] >= 0.5).astype(int)}

    def val_f1(n):
        v = results[n]["validation"]["f1"]
        return v["mean"] if isinstance(v, dict) else v
    selected = max(("logistic_regression", "svm", "distilbert"), key=val_f1)
    best_linear = max(("logistic_regression", "svm"), key=val_f1)
    p_bert_vs_linear = mcnemar(te["label"], results["distilbert"]["predTest"], results[best_linear]["predTest"])
    save_claim_models(models, selected)
    return _store("claim_detection", "Environmental-claim detection", results, selected, params, write_db,
                  {"evaluation": "Chosen on the ClimateBERT validation split; reported on its test split and on Green Claims tweets (out-of-domain, never trained on)",
                   "significance": {"test": "exact McNemar, DistilBERT vs best TF-IDF model on the test split",
                                    "against": best_linear, "pValue": p_bert_vs_linear},
                   "data": {"train": len(tr), "validation": len(va), "test": len(te), "outOfDomain": len(ood)}})


def save_claim_models(models: dict, selected: str) -> None:
    import joblib
    d = artifacts_dir() / "greenwashing"
    d.mkdir(exist_ok=True)
    for n in ("logistic_regression", "svm"):
        joblib.dump(models[n], d / f"claim_{n}.joblib")
    models["distilbert"].save(d / "claim_distilbert")
    (d / "claim_selected.json").write_text(json.dumps({"model": selected, "version": VERSION}), encoding="utf-8")


# ---------------------------------------------------------------- 2. greenwashing classification
def train_greenwashing(write_db: bool, quick: bool = False) -> dict:
    from sklearn.model_selection import GridSearchCV, StratifiedGroupKFold, StratifiedKFold
    df = pd.read_csv(DATA / "greenwashing_classification.csv")
    df = df[df["duplicateOf"].isna()] if "duplicateOf" in df else df
    X = df["text"].tolist()
    y = (df["label"] == "greenwashing").astype(int).to_numpy()
    groups = df["company"].fillna("row-" + df["sourceRowId"].astype(str)).str.lower().str.strip().to_numpy()
    repeats = 1 if quick else 3
    log.info("greenwashing: %d claims (%d greenwashing), %d companies; grouped 5-fold CV × %d", len(y), y.sum(), len(set(groups)), repeats)
    from src.ml.greenwashing.transformer import DistilBertClassifier
    names = ["keyword", "logistic_regression", "svm", "distilbert"]
    oof = {n: np.full((len(y), repeats), np.nan) for n in names}
    fold_f1 = {n: [] for n in names}
    chosen = {"logistic_regression": [], "svm": []}
    for rep in range(repeats):
        cv = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=rep)
        for k, (tr, te) in enumerate(cv.split(X, y, groups)):
            Xtr, Xte = [X[i] for i in tr], [X[i] for i in te]
            inner = StratifiedKFold(3, shuffle=True, random_state=rep)
            for name, make in (("logistic_regression", tfidf_lr), ("svm", tfidf_svm)):
                g = GridSearchCV(make(), {"clf__C" if name == "logistic_regression" else "clf__estimator__C": [0.3, 1.0, 3.0, 10.0]},
                                 cv=inner, scoring="f1").fit(Xtr, y[tr])
                chosen[name].append(list(g.best_params_.values())[0])
                oof[name][te, rep] = g.predict_proba(Xte)[:, 1]
            oof["keyword"][te, rep] = KeywordGreenwash().predict_proba(Xte)[:, 1]
            log.info("  repeat %d fold %d: DistilBERT…", rep, k)
            bert = DistilBertClassifier(epochs=1 if quick else 4, seed=rep).fit(Xtr, y[tr].tolist())
            oof["distilbert"][te, rep] = bert.predict_proba(Xte)
            for n in names:
                fold_f1[n].append(metrics(y[te], oof[n][te, rep])["f1"])
    results = {}
    for n in names:
        per_rep = [metrics(y, oof[n][:, r]) for r in range(repeats)]
        agg = {k: {"mean": float(np.mean([m[k] for m in per_rep])), "std": float(np.std([m[k] for m in per_rep]))}
               for k in ("f1", "precision", "recall", "accuracy", "macroF1", "prAuc")} | {"n": int(len(y))}
        results[n] = {"crossValidation": agg, "foldF1": fold_f1[n], "pred0": (oof[n][:, 0] >= 0.5).astype(int)}
    selected = max(("logistic_regression", "svm", "distilbert"), key=lambda n: results[n]["crossValidation"]["f1"]["mean"])
    best_linear = max(("logistic_regression", "svm"), key=lambda n: results[n]["crossValidation"]["f1"]["mean"])
    p = mcnemar(y, results["distilbert"]["pred0"], results[best_linear]["pred0"])
    # final model on all data, for the product
    import joblib
    d = artifacts_dir() / "greenwashing"
    d.mkdir(exist_ok=True)
    final_C = {n: max(set(v), key=v.count) for n, v in chosen.items()}
    joblib.dump(tfidf_lr(final_C["logistic_regression"]).fit(X, y), d / "gw_logistic_regression.joblib")
    joblib.dump(tfidf_svm(final_C["svm"]).fit(X, y), d / "gw_svm.joblib")
    if selected == "distilbert":
        DistilBertClassifier(epochs=1 if quick else 4, seed=0).fit(X, y.tolist()).save(d / "gw_distilbert")
    (d / "gw_selected.json").write_text(json.dumps({"model": selected, "version": VERSION}), encoding="utf-8")
    params = {"logistic_regression": {"C (most chosen)": final_C["logistic_regression"]},
              "svm": {"C (most chosen)": final_C["svm"]}, "distilbert": {"epochs": 4, "lr": 5e-5, "maxLen": 128}}
    return _store("greenwashing_classification", "Greenwashing classification", results, selected, params, write_db,
                  {"evaluation": f"5-fold cross-validation grouped by company (no company in both train and test), × {repeats} repeats; C tuned inside each training fold",
                   "significance": {"test": "exact McNemar on repeat-1 out-of-fold predictions, DistilBERT vs best TF-IDF model",
                                    "against": best_linear, "pValue": p},
                   "data": {"claims": int(len(y)), "greenwashing": int(y.sum()), "companies": int(len(set(groups)))},
                   "caveat": "The practice claims were written and labelled by an AI model from real reports and news articles (EmeraldData), not by human experts; on BRSR report sentences the model is a signal, not a verdict."})


# ---------------------------------------------------------------- 3. retrieval
def train_retrieval(write_db: bool, quick: bool = False) -> dict:
    from src.ml.greenwashing import retrieval, text
    rows = text.corpus()
    if quick:
        keep = sorted({r["symbol"] for r in rows})[:15]
        rows = [r for r in rows if r["symbol"] in keep]
    log.info("retrieval: embedding %d passages with %s…", len(rows), retrieval.ST_MODEL)
    emb = retrieval.embed([r["text"] for r in rows])
    bench = retrieval.benchmark(rows, emb)
    d = artifacts_dir() / "greenwashing" / "retrieval"
    d.mkdir(parents=True, exist_ok=True)
    np.save(d / "embeddings.npy", emb.astype(np.float32))
    pd.DataFrame(rows).to_parquet(d / "passages.parquet", index=False)
    r = bench["retrievers"]
    selected = max(r, key=lambda n: r[n]["all"]["ndcg10"])
    pq = bench["perQuery"]
    tests = {f"{a}_vs_{b}": retrieval.paired_test(pq[a], pq[b]) for a, b in
             (("sentence_transformer", "bm25"), ("hybrid", "bm25"), ("hybrid", "sentence_transformer"))}
    results = {n: {"all": v["all"], "plain": v["plain"], "keyword": v["keyword"], "byTopic": v["byTopic"]} for n, v in r.items()}
    (d / "selected.json").write_text(json.dumps({"retriever": selected, "model": retrieval.ST_MODEL, "version": VERSION}), encoding="utf-8")
    return _store("evidence_retrieval", "Evidence retrieval in BRSR text", results, selected,
                  {"sentence_transformer": {"model": retrieval.ST_MODEL}, "bm25": {"k1": 1.5, "b": 0.75}, "hybrid": {"rrfK": 60}},
                  write_db, {"evaluation": f"{bench['queries']} queries ({len(retrieval.TOPICS)} BRSR questions × 2 wordings) over each company's own passages; relevant = the passages answering that question",
                             "significance": {"test": "Wilcoxon signed-rank on per-query nDCG@10", "pValues": tests},
                             "data": {"companies": bench["companies"], "passages": bench["passages"], "queries": bench["queries"]}},
                  primary=("all", "ndcg10"))


# ---------------------------------------------------------------- store
def _store(task: str, label: str, results: dict, selected: str, params: dict, write_db: bool, info: dict,
           primary: tuple[str, str] | None = None) -> dict:
    def flat(v, prefix=""):
        out = {}
        for k, x in v.items():
            if isinstance(x, dict):
                out.update(flat(x, f"{prefix}{k}_"))
            elif isinstance(x, (int, float)) and not isinstance(x, bool):
                out[f"{prefix}{k}"] = x
        return out
    clean = {n: {k: v for k, v in r.items() if k not in ("predTest", "pred0", "foldF1")} for n, r in results.items()}
    metrics_flat = {f"{n}_{k}": v for n, r in clean.items() for k, v in flat(r).items() if "byTopic" not in k}
    run_id = mlflow_log(f"econex-m5-{task.replace('_', '-')}", f"{task}-{VERSION}",
                        {"task": task, "selected": selected, "params": params, "version": VERSION, **{k: json.dumps(v, default=str) for k, v in info.items()}},
                        metrics_flat, tags={"module": "M5"})
    docs = [{"module": "M5", "task": task, "taskLabel": label, "target": task, "model": n, "modelLabel": LABELS.get(n, n),
             "version": VERSION, "results": r, "params": params.get(n), "selected": n == selected, "mlflowRunId": run_id,
             "trainedAt": now(), **info} for n, r in clean.items()]
    if write_db:
        from src.core.db import get_db
        save_evaluations(get_db(), docs)
    head = clean[selected]
    key = primary or ("test" if "test" in head else "crossValidation", "f1")
    simple = next((n for n in ("keyword", "bm25") if n in clean), None)

    def score(name: str) -> float:
        val = clean[name][key[0]][key[1]]
        return val["mean"] if isinstance(val, dict) else val

    register(f"greenwashing-{task.replace('_', '-')}", VERSION, label,
             {key[1]: score(selected)}, run_id, passed=simple is None or score(selected) > score(simple))
    log.info("%s: selected %s; %s", task, selected, json.dumps({n: (r.get("test") or r.get("crossValidation") or r.get("all")) for n, r in clean.items()}, default=str)[:1500])
    return {"selected": selected, **info}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    for noisy in ("httpx", "huggingface_hub", "sentence_transformers", "urllib3"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Module 5 training (claims, greenwashing, retrieval)")
    ap.add_argument("what", choices=["claims", "greenwashing", "retrieval", "all"])
    ap.add_argument("--no-db", action="store_true")
    ap.add_argument("--quick", action="store_true", help="smoke test: 1 seed / 1 epoch / small corpus")
    a = ap.parse_args()
    out = {}
    if a.what in ("retrieval", "all"):
        out["retrieval"] = train_retrieval(not a.no_db, a.quick)
    if a.what in ("claims", "all"):
        out["claims"] = train_claims(not a.no_db, a.quick)
    if a.what in ("greenwashing", "all"):
        out["greenwashing"] = train_greenwashing(not a.no_db, a.quick)
    log.info("done: %s", json.dumps(out, default=str)[:3000])


if __name__ == "__main__":
    main()
