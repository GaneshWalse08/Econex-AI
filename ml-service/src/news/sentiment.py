"""Module 6: news-headline sentiment. VADER vs TF-IDF + logistic regression vs FinBERT.

  python -m src.news.sentiment prepare            # SEntFiN → grouped train/val/test + 2 out-of-domain sets
  python -m src.news.sentiment train [--no-db] [--quick]
  python -m src.news.sentiment score [--no-db]     # apply the selected model to verified company headlines

Data (all labels: 0 = negative, 1 = neutral, 2 = positive):
  * SEntFiN 1.0 (MIT; Sinha et al., JASIST 2022): 10,753 Indian (Economic Times) headlines with a
    sentiment PER COMPANY mentioned → 14,405 (headline, company, label) rows. Split 70/15/15 by
    headline, so the same headline never sits in two splits.
  * Out-of-domain tests, never used for training or choosing:
      - Twitter financial news (MIT, zeroshot/twitter-financial-news-sentiment, validation split);
      - Financial PhraseBank, sentences all annotators agreed on (CC BY-NC-SA 3.0).
    FinBERT was itself trained on Financial PhraseBank, so its PhraseBank score is NOT out-of-domain;
    the report says so.

Models:
  * vader: lexicon rules (compound ≥ 0.05 positive, ≤ -0.05 negative), no training; reads the headline only.
  * logistic_regression: TF-IDF word 1–2-grams + char 2–5-grams; the company asked about is replaced by
    the token "targetco", so the same headline can get a different answer per company. C chosen on validation.
  * finbert_zero_shot: ProsusAI/finbert as published (headline only).
  * finbert: FinBERT fine-tuned on SEntFiN with (headline, company) pairs; 3 seeds, the seed with the
    best validation macro-F1 is kept; test reported as mean ± SD over seeds.
The selected model is the one with the best VALIDATION macro-F1. Test numbers are reported, never used to choose.
"""
from __future__ import annotations

import argparse
import ast
import json
import logging
import re
import sys
import zipfile

import numpy as np
import pandas as pd

from src.core.config import SERVICE_ROOT
from src.ml.common import artifacts_dir, mlflow_log, now, online_models, register, save_evaluations, small_models

log = logging.getLogger("news.sentiment")
VERSION = "m6-v1.0"
RAW = SERVICE_ROOT / "data" / "raw" / "news_sentiment"
DATA = SERVICE_ROOT / "data" / "processed" / "news_sentiment"
LABEL_NAMES = ("negative", "neutral", "positive")
LABEL_ID = {n: i for i, n in enumerate(LABEL_NAMES)}
MODEL_LABELS = {"vader": "VADER (word-list rules)", "logistic_regression": "Logistic regression (TF-IDF)",
                "finbert_zero_shot": "FinBERT (as published)", "finbert": "FinBERT (fine-tuned on Indian headlines)"}
SEEDS = (0, 1, 2)
_PAIR = re.compile(r"""['"](.+?)['"]:\s*['"](positive|negative|neutral)['"]""")


# ---------------------------------------------------------------- data
def _latest(name: str):
    """The newest downloaded version folder of one source (fetch.py stores data/raw/news_sentiment/<name>/<hash>/)."""
    dirs = sorted((RAW / name).glob("*/"), key=lambda p: p.stat().st_mtime)
    if not dirs:
        raise FileNotFoundError(f"{name} not downloaded: run python -m src.datasets.fetch")
    return dirs[-1]


def parse_decisions(s: str) -> dict[str, str]:
    """SEntFiN's 'Decisions' column is a Python dict as text; a few names contain an apostrophe
    ("Osian's Art Fund") that breaks literal_eval, so those are read with a pattern instead."""
    try:
        d = ast.literal_eval(s)
        if isinstance(d, dict):
            return {str(k): str(v) for k, v in d.items()}
    except (ValueError, SyntaxError):
        pass
    return dict(_PAIR.findall(s))


def norm_title(t: str) -> str:
    return re.sub(r"\W+", " ", str(t).lower()).strip()


def sentfin_rows() -> pd.DataFrame:
    df = pd.read_csv(_latest("sentfin") / "SEntFiN.csv")
    rows = []
    for title, dec in zip(df["Title"], df["Decisions"]):
        for ent, lab in parse_decisions(dec).items():
            if lab in LABEL_ID:
                rows.append({"text": str(title).strip(), "entity": ent.strip(), "label": LABEL_ID[lab]})
    out = pd.DataFrame(rows)
    out["group"] = out["text"].map(norm_title)
    return out


def grouped_split(df: pd.DataFrame, seed: int = 42, frac=(0.70, 0.15)) -> pd.Series:
    """train / val / test by headline group, so no headline is in two splits."""
    groups = df["group"].drop_duplicates().to_numpy()
    rng = np.random.default_rng(seed)
    rng.shuffle(groups)
    a, b = int(frac[0] * len(groups)), int((frac[0] + frac[1]) * len(groups))
    where = {g: "train" for g in groups[:a]} | {g: "val" for g in groups[a:b]} | {g: "test" for g in groups[b:]}
    return df["group"].map(where)


def twitter_rows() -> pd.DataFrame:
    df = pd.read_csv(_latest("twitter_fin_news_sentiment") / "sent_valid.csv")
    to = {0: LABEL_ID["negative"], 1: LABEL_ID["positive"], 2: LABEL_ID["neutral"]}  # 0 Bearish, 1 Bullish, 2 Neutral
    return pd.DataFrame({"text": df["text"].astype(str).str.strip(), "entity": "", "label": df["label"].map(to)})


def phrasebank_rows() -> pd.DataFrame:
    with zipfile.ZipFile(_latest("financial_phrasebank") / "data__FinancialPhraseBank-v1.0.zip") as z:
        raw = z.read("FinancialPhraseBank-v1.0/Sentences_AllAgree.txt").decode("latin-1")
    rows = []
    for line in raw.splitlines():
        if "@" in line:
            text, lab = line.rsplit("@", 1)
            if lab.strip() in LABEL_ID:
                rows.append({"text": text.strip(), "entity": "", "label": LABEL_ID[lab.strip()]})
    return pd.DataFrame(rows)


def prepare() -> dict:
    DATA.mkdir(parents=True, exist_ok=True)
    sf = sentfin_rows()
    sf["split"] = grouped_split(sf)
    sf.to_parquet(DATA / "sentfin.parquet", index=False)
    tw, pb = twitter_rows(), phrasebank_rows()
    tw.to_parquet(DATA / "twitter.parquet", index=False)
    pb.to_parquet(DATA / "phrasebank.parquet", index=False)
    info = {"sentfin": {s: {"rows": int((sf.split == s).sum()), "headlines": int(sf[sf.split == s].group.nunique()),
                            "labels": {LABEL_NAMES[k]: int(v) for k, v in sf[sf.split == s].label.value_counts().sort_index().items()}}
                        for s in ("train", "val", "test")},
            "twitter": {"rows": len(tw), "labels": {LABEL_NAMES[k]: int(v) for k, v in tw.label.value_counts().sort_index().items()}},
            "phrasebank": {"rows": len(pb), "labels": {LABEL_NAMES[k]: int(v) for k, v in pb.label.value_counts().sort_index().items()}}}
    (DATA / "summary.json").write_text(json.dumps(info, indent=2), encoding="utf-8")
    log.info("prepared: %s", json.dumps(info))
    return info


def load() -> dict[str, pd.DataFrame]:
    if not (DATA / "sentfin.parquet").exists():
        prepare()
    sf = pd.read_parquet(DATA / "sentfin.parquet")
    return {"train": sf[sf.split == "train"].reset_index(drop=True), "val": sf[sf.split == "val"].reset_index(drop=True),
            "test": sf[sf.split == "test"].reset_index(drop=True),
            "twitter": pd.read_parquet(DATA / "twitter.parquet"), "phrasebank": pd.read_parquet(DATA / "phrasebank.parquet")}


# ---------------------------------------------------------------- models
def mark_entity(text: str, entity: str) -> str:
    """Replace the company asked about with one token, so a linear model can tell 'which company'."""
    if not entity:
        return text
    return re.sub(re.escape(entity), " targetco ", text, flags=re.I)


class Vader:
    def __init__(self):
        from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
        self.sia = SentimentIntensityAnalyzer()

    def predict_proba(self, texts, entities=None) -> np.ndarray:
        """Not real probabilities: one-hot of the rule's decision (VADER has no calibrated scores)."""
        out = np.zeros((len(texts), 3))
        for i, t in enumerate(texts):
            c = self.sia.polarity_scores(t)["compound"]
            out[i, 2 if c >= 0.05 else 0 if c <= -0.05 else 1] = 1.0
        return out


class TfidfLR:
    def __init__(self, C: float = 1.0):
        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.linear_model import LogisticRegression
        from sklearn.pipeline import FeatureUnion, Pipeline
        self.C = C
        self.pipe = Pipeline([
            ("feats", FeatureUnion([
                ("word", TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=50000)),
                ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=3, sublinear_tf=True, max_features=80000))])),
            ("clf", LogisticRegression(C=C, max_iter=3000, class_weight="balanced"))])

    def fit(self, texts, entities, labels) -> "TfidfLR":
        self.pipe.fit([mark_entity(t, e) for t, e in zip(texts, entities)], labels)
        return self

    def predict_proba(self, texts, entities=None) -> np.ndarray:
        ents = entities if entities is not None else [""] * len(texts)
        return self.pipe.predict_proba([mark_entity(t, e) for t, e in zip(texts, ents)])


# ---------------------------------------------------------------- metrics
def metrics(y, prob) -> dict:
    from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_recall_fscore_support
    y, pred = np.asarray(y), np.asarray(prob).argmax(1)
    p, r, f, s = precision_recall_fscore_support(y, pred, labels=[0, 1, 2], average=None, zero_division=0)
    return {"macroF1": float(f1_score(y, pred, average="macro", labels=[0, 1, 2], zero_division=0)),
            "accuracy": float(accuracy_score(y, pred)), "n": int(len(y)),
            "perClass": {LABEL_NAMES[i]: {"precision": float(p[i]), "recall": float(r[i]), "f1": float(f[i]), "support": int(s[i])}
                         for i in range(3)},
            "confusion": confusion_matrix(y, pred, labels=[0, 1, 2]).tolist()}


def mcnemar(y, a, b) -> float | None:
    """Exact McNemar p-value on the same items: do two models make different mistakes?"""
    from scipy.stats import binomtest
    y, a, b = np.asarray(y), np.asarray(a), np.asarray(b)
    n01, n10 = int(((a == y) & (b != y)).sum()), int(((a != y) & (b == y)).sum())
    return float(binomtest(n01, n01 + n10, 0.5).pvalue) if n01 + n10 else None


def _cols(df: pd.DataFrame):
    return df["text"].tolist(), df["entity"].tolist(), df["label"].to_numpy()


def _evaluate(model, d: dict[str, pd.DataFrame], entity_aware: bool) -> tuple[dict, dict]:
    """Scores on val / test / twitter / phrasebank; returns (metrics, test predictions)."""
    res, preds = {}, {}
    for split in ("val", "test", "twitter", "phrasebank"):
        t, e, y = _cols(d[split])
        prob = model.predict_proba(t, e if entity_aware else None)
        res[split] = metrics(y, prob)
        preds[split] = prob.argmax(1)
    return res, preds


# ---------------------------------------------------------------- training
def train(write_db: bool, quick: bool = False) -> dict:
    from src.news.finbert import FinBert
    d = load()
    if quick:
        d = {k: v.sample(min(len(v), 300 if k == "train" else 150), random_state=0).reset_index(drop=True) for k, v in d.items()}
    tr_t, tr_e, tr_y = _cols(d["train"])
    va_t, va_e, va_y = _cols(d["val"])
    results, preds, params = {}, {}, {}

    log.info("VADER")
    results["vader"], preds["vader"] = _evaluate(Vader(), d, entity_aware=False)
    params["vader"] = {"rule": "compound >= 0.05 positive, <= -0.05 negative"}

    log.info("TF-IDF + logistic regression")
    best = None
    for C in (0.3, 1.0, 3.0, 10.0):
        m = TfidfLR(C).fit(tr_t, tr_e, tr_y)
        f = metrics(va_y, m.predict_proba(va_t, va_e))["macroF1"]
        log.info("  C=%s validation macro-F1 %.3f", C, f)
        if best is None or f > best[0]:
            best = (f, C, m)
    lr = best[2]
    results["logistic_regression"], preds["logistic_regression"] = _evaluate(lr, d, entity_aware=True)
    params["logistic_regression"] = {"C": best[1], "features": "word 1-2 + char 2-5 TF-IDF, company → 'targetco'"}

    log.info("FinBERT zero-shot")
    results["finbert_zero_shot"], preds["finbert_zero_shot"] = _evaluate(FinBert.pretrained(), d, entity_aware=False)
    params["finbert_zero_shot"] = {"model": "ProsusAI/finbert", "input": "headline only"}

    log.info("FinBERT fine-tuned (headline, company)")
    seeds = SEEDS[:1] if quick else SEEDS
    runs = []
    for s in seeds:
        log.info("  seed %d", s)
        m = FinBert(epochs=1 if quick else 3, seed=s).fit(tr_t, tr_e, tr_y, va_t, va_e, va_y, log=log)
        r, p = _evaluate(m, d, entity_aware=True)
        runs.append((r["val"]["macroF1"], s, m, r, p))
    runs.sort(key=lambda x: -x[0])
    keep = runs[0]
    fin = dict(keep[3])
    for split in ("test", "twitter", "phrasebank"):
        vals = [r[3][split]["macroF1"] for r in runs]
        fin[split] = {**fin[split], "macroF1Seeds": {"mean": float(np.mean(vals)), "sd": float(np.std(vals, ddof=1)) if len(vals) > 1 else 0.0,
                                                    "values": [float(v) for v in vals]}}
    results["finbert"], preds["finbert"] = fin, keep[4]
    params["finbert"] = {"base": "ProsusAI/finbert", "input": "(headline, company) pair", "lr": 2e-5, "batch": 32,
                         "maxEpochs": 1 if quick else 3, "bestEpoch": keep[2].best_epoch, "seeds": list(seeds), "keptSeed": keep[1]}

    selected = max(results, key=lambda n: results[n]["val"]["macroF1"])
    others = sorted((n for n in results if n != selected), key=lambda n: -results[n]["val"]["macroF1"])
    y_test = d["test"]["label"].to_numpy()
    significance = {f"{selected}_vs_{o}": mcnemar(y_test, preds[selected]["test"], preds[o]["test"]) for o in others}

    out_dir = artifacts_dir() / "news_sentiment"
    out_dir.mkdir(parents=True, exist_ok=True)
    if not quick:
        keep[2].save(out_dir / "finbert")
        import joblib
        joblib.dump(lr, out_dir / "logistic_regression.joblib")
        (out_dir / "selected.json").write_text(json.dumps({"selected": selected, "version": VERSION, "trainedAt": now().isoformat()}),
                                               encoding="utf-8")

    summary = json.loads((DATA / "summary.json").read_text(encoding="utf-8")) if (DATA / "summary.json").exists() else {}
    info = {"significance": significance, "data": summary, "quick": quick,
            "notes": ["FinBERT (both versions) was originally trained on Financial PhraseBank, so its PhraseBank score is not out-of-domain.",
                      "VADER and FinBERT zero-shot read the headline only; the other two are told which company is asked about.",
                      "Selection uses validation macro-F1 only."]}
    return _store(results, selected, params, write_db and not quick, info)


def _store(results: dict, selected: str, params: dict, write_db: bool, info: dict) -> dict:
    flat = {f"{n}_{s}_{k}": v for n, r in results.items() for s, m in r.items() for k, v in m.items() if isinstance(v, (int, float))}
    run_id = None if info["quick"] else mlflow_log("econex-m6-news-sentiment", f"sentiment-{VERSION}",
                        {"selected": selected, "version": VERSION, "params": params, "significance": info["significance"]},
                        flat, tags={"module": "M6"})
    docs = [{"module": "M6", "task": "news_sentiment", "taskLabel": "News headline sentiment", "target": "sentiment",
             "model": n, "modelLabel": MODEL_LABELS[n], "version": VERSION, "results": r, "params": params.get(n),
             "selected": n == selected, "mlflowRunId": run_id, "trainedAt": now(), **info} for n, r in results.items()]
    if write_db:
        from src.core.db import get_db
        save_evaluations(get_db(), docs)
        register("news-sentiment", VERSION, "News headline sentiment", {"macroF1": results[selected]["test"]["macroF1"]}, run_id,
                 passed=results[selected]["test"]["macroF1"] > results["vader"]["test"]["macroF1"])
    table = {n: {s: round(r[s]["macroF1"], 3) for s in ("val", "test", "twitter", "phrasebank")} for n, r in results.items()}
    log.info("selected %s; macro-F1 %s; McNemar %s", selected, json.dumps(table), json.dumps(info["significance"]))
    return {"selected": selected, "macroF1": table, "significance": info["significance"]}


# ---------------------------------------------------------------- scoring collected news
def _load_small(path):
    """The file was saved by `python -m src.news.sentiment`, so it calls its class `__main__.TfidfLR`. Other programs have another
    `__main__`: the name is added there. The file itself stays the tested one."""
    import joblib
    main = sys.modules["__main__"]
    if not hasattr(main, "TfidfLR"):
        main.TfidfLR = TfidfLR
    return joblib.load(path)


def chosen() -> dict:
    """{"selected", "version"}: the model that reads headlines here. The small tested one where the large ones are not available."""
    if small_models():
        return {"selected": "logistic_regression", "version": VERSION}
    return json.loads((artifacts_dir() / "news_sentiment" / "selected.json").read_text(encoding="utf-8"))


def load_selected():
    """(name, model, entity_aware) for the model chosen in the last full training run."""
    d = artifacts_dir() / "news_sentiment"
    if small_models():
        online_models()
    sel = chosen()["selected"]
    if sel == "vader":
        return sel, Vader(), False
    if sel == "logistic_regression":
        return sel, _load_small(d / "logistic_regression.joblib"), True
    from src.news.finbert import FinBert
    if sel == "finbert_zero_shot":
        return sel, FinBert.pretrained(), False
    return sel, FinBert.load(d / "finbert"), True


def _stored_moods(cols: list[str]) -> pd.DataFrame:
    from src.core.db import get_db
    keys = ["symbol", "articleId", "title"]
    return pd.DataFrame(list(get_db()["newsarticles"].find({"relation": "about", "sentiment": {"$ne": None}}, {"_id": 0, **{c: 1 for c in keys + cols}})))


def score(write_db: bool) -> dict:
    """Adds sentiment to every collected headline (data/processed/news/articles.parquet → articles_scored.parquet).
    The company the headline was linked to is passed to entity-aware models."""
    src = SERVICE_ROOT / "data" / "processed" / "news" / "articles.parquet"
    if not src.exists():
        raise FileNotFoundError("no collected news yet: run python -m src.news.pipeline live")
    df = pd.read_parquet(src)
    if (df["relation"] != "about").any():  # a "mentioned" link must never be scored as news about the company
        raise ValueError("articles.parquet holds links that are not verified as about the company")
    if df.empty:
        src.with_name("articles_scored.parquet").unlink(missing_ok=True)
        return {"model": None, "articles": 0, "newlyScored": 0, "labels": {}}
    selected = chosen()
    cols = ["sentiment", "pNegative", "pNeutral", "pPositive", "sentimentScore", "sentimentModel", "sentimentVersion"]
    df = df.reindex(columns=[*df.columns, *cols])
    df[["sentiment", "sentimentModel", "sentimentVersion"]] = df[["sentiment", "sentimentModel", "sentimentVersion"]].astype(object)
    done = src.with_name("articles_scored.parquet")
    if done.exists():  # only new headlines need the model
        old = pd.read_parquet(done)
    else:  # a new computer (GitHub Actions starts empty every time): the moods are in the database
        old = _stored_moods(cols) if write_db else pd.DataFrame()
    if len(old):
        if "articleId" in old and set(old["sentimentModel"]) == {selected["selected"]} and set(old["sentimentVersion"]) == {selected["version"]}:
            keys = ["symbol", "articleId", "title"]
            df = df.drop(columns=cols).merge(old[keys + cols].drop_duplicates(keys), on=keys, how="left")
    todo = df["sentiment"].isna()
    name = selected["selected"]
    if todo.any():
        name, model, entity_aware = load_selected()
        new = df[todo]
        prob = model.predict_proba(new["title"].tolist(), new["matchedName"].tolist() if entity_aware else None)
        df.loc[todo, "sentiment"] = [LABEL_NAMES[i] for i in prob.argmax(1)]
        df.loc[todo, ["pNegative", "pNeutral", "pPositive"]] = prob
        df.loc[todo, "sentimentScore"] = prob[:, 2] - prob[:, 0]          # -1 (surely negative) … +1 (surely positive)
        df.loc[todo, "sentimentModel"], df.loc[todo, "sentimentVersion"] = name, selected["version"]
    df.to_parquet(done, index=False)
    if write_db:
        from pymongo import UpdateOne

        from src.core.db import get_db
        ops = [UpdateOne({"symbol": r["symbol"], "articleId": r["articleId"], "relation": "about"}, {"$set": {c: r[c] for c in cols}})
               for r in df.to_dict("records")]
        db = get_db()
        for i in range(0, len(ops), 1000):
            db["newsarticles"].bulk_write(ops[i:i + 1000], ordered=False)
    counts = df["sentiment"].value_counts().to_dict()
    return {"model": name, "articles": int(len(df)), "newlyScored": int(todo.sum()), "labels": {k: int(v) for k, v in counts.items()}}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    for noisy in ("httpx", "huggingface_hub", "urllib3", "transformers"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Module 6 news sentiment")
    ap.add_argument("what", choices=["prepare", "train", "score"])
    ap.add_argument("--no-db", action="store_true")
    ap.add_argument("--quick", action="store_true", help="smoke test on a few hundred rows, 1 seed, 1 epoch; saves nothing")
    a = ap.parse_args()
    out = prepare() if a.what == "prepare" else score(not a.no_db) if a.what == "score" else train(not a.no_db, a.quick)
    log.info("done: %s", json.dumps(out, default=str)[:3000])


if __name__ == "__main__":
    main()
