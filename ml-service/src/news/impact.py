"""Module 7: does news help predict a stock's next-day move? Price-only vs price + news.

  python -m src.news.impact run [--no-db]      # the impact test on the saved news history
  python -m src.news.impact daily [--no-db]    # only the per-day news table

News used: the saved history (src.news.gal), one source with the same coverage on every day. Live news is not mixed in: its
coverage differs, and the model would learn the change of source. A missing day stops the test.

Panel: one row per (stock, trading day t) inside the news window.
  * A headline belongs to the first trading day whose 15:30 IST close comes AFTER it was seen, so
    news after the close counts for the next day. Nothing published after the close of t is used for t.
  * Price features (known at the close of t): returns over 1/5/20 days, return vs NIFTY 50 over 1 day,
    20-day volatility, volume vs its 20-day normal (z-score), NIFTY 50 return over 1/5 days, distance from
    the 50-day average.
  * News features (headlines up to the close of t): count today, mean sentiment today, share negative,
    share positive, count and mean sentiment over 5 days, today's sentiment minus the 5-day mean.
    A day with no headline has count 0 and sentiment 0 plus a has-news flag (0 = "no news", not "neutral news").
  * Targets for t+1 (the next trading day): abnormal return = stock return − NIFTY 50 return;
    direction (abnormal return > 0); size of the move |abnormal return|.

Test: monthly walk-forward in time order. For each test month the month before it is the validation month: it only picks the
model setting. The model is then trained again on every earlier month and predicts the test month once. At least
MIN_TRAIN_MONTHS come before the first test month. Every model is also compared with a naive guess made from the training
months alone (no difference from the NIFTY 50; the usual share of up days; the average size of a move). Two model families (linear, random forest) × two feature sets (price, price+news).
Price vs price+news is compared with a Diebold-Mariano test on the DAILY average loss difference
(stocks on the same day move together, so single rows are not independent), Newey-West variance, lag 5.
Also reported: the same comparison only on stock-days that had news, and a descriptive event study
(average abnormal return on and after negative / neutral / positive news days vs days without news), and the sector record
(how often a sector's clear news mood and its move vs the NIFTY 50 pointed the same way, same cut-offs as the News impact page).
Six comparisons are made, so a verdict needs a Holm-corrected p below 0.05.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from datetime import time

import numpy as np
import pandas as pd

from src.core.config import SERVICE_ROOT
from src.ml.common import mlflow_log, now, register, save_evaluations

log = logging.getLogger("news.impact")
VERSION = "m7-v1.2"
NEWS = SERVICE_ROOT / "data" / "processed" / "news"
MARKET = "^NSEI"
CLOSE_IST = time(15, 30)
MIN_TRAIN_MONTHS = 3
PRICE_FEATURES = ["ret1", "ret5", "ret20", "abn1", "vol20", "volumeZ", "mkt1", "mkt5", "dist50"]
NEWS_FEATURES = ["hasNews", "newsCount", "newsMean", "newsShareNeg", "newsSharePos", "news5Count", "news5Mean", "newsSurprise"]
TASKS = {"abnormal_return": ("Next-day return vs NIFTY 50", "regression"),
         "direction": ("Next-day up or down vs NIFTY 50", "classification"),
         "move_size": ("Size of next-day move", "regression")}
MODEL_LABELS = {"linear": "Linear (Ridge / logistic)", "random_forest": "Random forest"}


# ---------------------------------------------------------------- data
def load_articles() -> pd.DataFrame:
    path = NEWS / "articles_scored.parquet"
    if not path.exists():
        raise FileNotFoundError("no scored news yet: run python -m src.news.pipeline live")
    df = pd.read_parquet(path)
    if "relation" in df and (df["relation"] != "about").any():
        raise ValueError("only verified company news may enter the impact test")
    df["seenAt"] = pd.to_datetime(df["seenAt"], utc=True)
    return df


def load_history() -> tuple[pd.DataFrame, pd.Timestamp, pd.Timestamp]:
    """Saved history and its first and last day. The first week only warms up the 5-day news features."""
    path = NEWS / "history_scored.parquet"
    if not path.exists():
        raise FileNotFoundError("no news history yet: run python -m src.news.gal collect --from YYYY-MM-DD, then build")
    df = pd.read_parquet(path)
    if (df["relation"] != "about").any():
        raise ValueError("only verified company news may enter the impact test")
    df["seenAt"] = pd.to_datetime(df["seenAt"], utc=True)
    have = pd.DatetimeIndex(json.loads((NEWS / "history_days.json").read_text(encoding="utf-8")))
    missing = pd.date_range(have.min(), have.max()).difference(have)
    if len(missing):
        raise RuntimeError(f"{len(missing)} days of news are missing, first {missing[0].date()}: run src.news.gal collect again")
    return df, have.min(), have.max()


def check_history(df: pd.DataFrame, first: pd.Timestamp, last: pd.Timestamp) -> dict:
    """Facts about the news used, stored with the result. Anything that would spoil the test stops it."""
    from src.news import store
    need = ["symbol", "title", "url", "seenAt", "sentiment", "sentimentScore"]
    if df[need].isna().any().any():
        raise ValueError(f"missing values in the news history: {df[need].isna().sum().to_dict()}")
    day = df["seenAt"].dt.tz_convert(None).dt.normalize()
    if (day < first).any() or (day > last).any():
        raise ValueError("news outside the collected days")
    if not df["sentimentScore"].between(-1, 1).all():
        raise ValueError("a mood score outside -1 to 1")
    if n := int(df.assign(u=df["url"].map(store.canonical_url)).duplicated(["symbol", "u"]).sum()):
        raise ValueError(f"{n} repeated articles in the news history")
    of = _sectors()
    # a headline naming two companies is one headline
    per_day = day[~df.duplicated("url")].value_counts().reindex(pd.date_range(first, last), fill_value=0)
    return {"days": int(len(per_day)), "daysWithoutNews": int((per_day == 0).sum()), "perDayMedian": float(per_day.median()), "perDayMin": int(per_day.min()),
            "companies": int(df["symbol"].nunique()), "companiesWithoutSector": sorted(set(df["symbol"]) - set(of)),
            "sites": int(df["domain"].nunique()), "topCompanyShare": float(df["symbol"].value_counts(normalize=True).iloc[0]),
            "moods": {k: int(v) for k, v in df["sentiment"].value_counts().items()}}


def load_prices(symbols: list[str], start: pd.Timestamp) -> pd.DataFrame:
    from src.core.db import HISTORICAL_PRICES, get_db
    cur = get_db()[HISTORICAL_PRICES].find({"meta.symbol": {"$in": symbols + [MARKET]}, "date": {"$gte": start.to_pydatetime()}},
                                           {"_id": 0, "date": 1, "meta.symbol": 1, "adjClose": 1, "volume": 1})
    rows = [{"symbol": d["meta"]["symbol"], "date": pd.Timestamp(d["date"]).tz_localize(None).normalize(),
             "close": d["adjClose"], "volume": d.get("volume", 0.0)} for d in cur]
    return pd.DataFrame(rows).drop_duplicates(["symbol", "date"], keep="last").sort_values(["symbol", "date"])


def assign_trading_day(seen_utc: pd.Series, days: pd.DatetimeIndex) -> pd.Series:
    """First trading day whose 15:30 IST close is at or after the moment the headline was seen."""
    closes = (days + pd.Timedelta(hours=15, minutes=30)).tz_localize("Asia/Kolkata").tz_convert("UTC")
    idx = np.searchsorted(closes.tz_convert(None).to_numpy(), seen_utc.dt.tz_convert(None).to_numpy(), side="left")
    out = pd.Series(pd.NaT, index=seen_utc.index, dtype="datetime64[ns]")
    ok = idx < len(days)
    out[ok] = days.values[idx[ok]]
    return out


def daily_news(articles: pd.DataFrame, days: pd.DatetimeIndex) -> pd.DataFrame:
    a = articles.copy()
    a["date"] = assign_trading_day(a["seenAt"], days)
    a = a.dropna(subset=["date"])
    if a.empty:  # e.g. every headline is newer than the last stored close
        return pd.DataFrame({"symbol": pd.Series(dtype=str), "date": pd.Series(dtype="datetime64[ns]"), **{
            c: pd.Series(dtype=float) for c in ("newsCount", "newsMean", "newsShareNeg", "newsSharePos")}})
    g = a.groupby(["symbol", "date"])
    return pd.DataFrame({"newsCount": g.size(), "newsMean": g["sentimentScore"].mean(),
                         "newsShareNeg": g["sentiment"].apply(lambda s: (s == "negative").mean()),
                         "newsSharePos": g["sentiment"].apply(lambda s: (s == "positive").mean())}).reset_index()


def build_panel(prices: pd.DataFrame, news: pd.DataFrame, window_start: pd.Timestamp) -> pd.DataFrame:
    mkt = prices[prices.symbol == MARKET].set_index("date")["close"].sort_index()
    m_ret = mkt.pct_change()
    frames = []
    for sym, p in prices[prices.symbol != MARKET].groupby("symbol"):
        p = p.set_index("date").sort_index().reindex(mkt.index)  # market calendar; a missing stock day stays NaN
        c, v = p["close"], p["volume"]
        r = c.pct_change(fill_method=None)
        lv = np.log1p(v)
        f = pd.DataFrame(index=mkt.index)
        f["ret1"], f["ret5"], f["ret20"] = r, c.pct_change(5, fill_method=None), c.pct_change(20, fill_method=None)
        f["abn1"] = r - m_ret
        f["vol20"] = r.rolling(20).std()
        f["volumeZ"] = (lv - lv.rolling(20).mean()) / lv.rolling(20).std()
        f["mkt1"], f["mkt5"] = m_ret, mkt.pct_change(5)
        f["dist50"] = c / c.rolling(50).mean() - 1
        f["abnNext"] = f["abn1"].shift(-1)
        f["targetDate"] = pd.Series(f.index, index=f.index).shift(-1)
        f["symbol"] = sym
        frames.append(f.reset_index().rename(columns={"index": "date"}))
    panel = pd.concat(frames, ignore_index=True)
    panel = panel.merge(news, on=["symbol", "date"], how="left")
    panel["newsCount"] = panel["newsCount"].fillna(0)
    panel["hasNews"] = (panel["newsCount"] > 0).astype(float)
    for col in ("newsMean", "newsShareNeg", "newsSharePos"):
        panel[col] = panel[col].fillna(0.0)
    panel = panel.sort_values(["symbol", "date"])
    s = panel.groupby("symbol")
    panel["news5Count"] = s["newsCount"].transform(lambda x: x.rolling(5, min_periods=1).sum())
    weighted = panel["newsMean"] * panel["newsCount"]
    panel["news5Mean"] = (weighted.groupby(panel["symbol"]).transform(lambda x: x.rolling(5, min_periods=1).sum())
                          / panel["news5Count"].replace(0, np.nan)).fillna(0.0)
    prev5 = panel.groupby("symbol")["news5Mean"].shift(1).fillna(0.0)
    panel["newsSurprise"] = np.where(panel["hasNews"] > 0, panel["newsMean"] - prev5, 0.0)
    panel["direction"] = (panel["abnNext"] > 0).astype(float)
    panel["move_size"] = panel["abnNext"].abs()
    panel["abnormal_return"] = panel["abnNext"]
    panel = panel[panel["date"] >= window_start]
    return panel.dropna(subset=PRICE_FEATURES + ["abnNext"]).reset_index(drop=True)


# ---------------------------------------------------------------- models
GRID = {"linear": {"regression": [10.0, 100.0, 1000.0, 10000.0], "classification": [0.001, 0.01, 0.1, 1.0]},
        "random_forest": {"regression": [50, 200, 500], "classification": [50, 200, 500]}}


def make_model(family: str, kind: str, setting: float, seed: int = 0):
    from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
    from sklearn.linear_model import LogisticRegression, Ridge
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    if family == "linear":
        return make_pipeline(StandardScaler(), Ridge(alpha=setting) if kind == "regression" else LogisticRegression(C=setting, max_iter=2000))
    rf = dict(n_estimators=300, min_samples_leaf=int(setting), max_features=0.5, n_jobs=-1, random_state=seed)
    return RandomForestRegressor(**rf) if kind == "regression" else RandomForestClassifier(**rf)


def winsor(y: np.ndarray, lo: float, hi: float) -> np.ndarray:
    return np.clip(y, lo, hi)


def walk_forward(panel: pd.DataFrame, task: str, family: str, features: list[str]) -> pd.DataFrame:
    """Out-of-sample predictions for every test month."""
    kind = TASKS[task][1]
    months = sorted(panel["date"].dt.to_period("M").unique())
    per = panel["date"].dt.to_period("M")
    last_known = panel.groupby("symbol")["date"].shift(-1) if "targetDate" not in panel else panel["targetDate"]

    def fit_predict(tr: pd.DataFrame, te: pd.DataFrame, setting: float) -> np.ndarray:
        y = tr[task].to_numpy()
        if kind == "regression":  # 1 % / 99 % clipping of the training target so a few crashes do not dominate
            y = winsor(y, *np.nanpercentile(y, [1, 99]))
        m = make_model(family, kind, setting).fit(tr[features].to_numpy(), y)
        X = te[features].to_numpy()
        return m.predict(X) if kind == "regression" else m.predict_proba(X)[:, 1]

    def before(month) -> pd.DataFrame:
        """Rows whose OUTCOME was known before the month began: the last day's target is the next month's first return."""
        return panel[(per < month) & (last_known < month.start_time)]

    out = []
    for i in range(MIN_TRAIN_MONTHS, len(months)):
        te = panel[per == months[i]]
        if te.empty:
            continue
        fit, val, tr = before(months[i - 1]), panel[(per == months[i - 1]) & (last_known < months[i].start_time)], before(months[i])
        loss = {s: float(losses(task, pd.DataFrame({"y": val[task].to_numpy(), "pred": fit_predict(fit, val, s)})).mean()) for s in GRID[family][kind]}
        best = min(loss, key=loss.get)
        naive = 0.0 if task == "abnormal_return" else float(tr[task].mean())
        out.append(pd.DataFrame({"symbol": te["symbol"].values, "date": te["date"].values, "y": te[task].values, "pred": fit_predict(tr, te, best),
                                 "naive": naive, "hasNews": te["hasNews"].values, "setting": best}))
    return pd.concat(out, ignore_index=True)


def losses(task: str, df: pd.DataFrame, train_mean: float | None = None) -> np.ndarray:
    if TASKS[task][1] == "classification":
        p = np.clip(df["pred"].to_numpy(), 1e-6, 1 - 1e-6)
        y = df["y"].to_numpy()
        return -(y * np.log(p) + (1 - y) * np.log(1 - p))
    return (df["y"].to_numpy() - df["pred"].to_numpy()) ** 2


def score(task: str, df: pd.DataFrame) -> dict:
    from scipy.stats import spearmanr
    from sklearn.metrics import accuracy_score, roc_auc_score
    y, p = df["y"].to_numpy(), df["pred"].to_numpy()
    out = {"n": int(len(df)), "days": int(df["date"].nunique())}
    if TASKS[task][1] == "classification":
        out.update(accuracy=float(accuracy_score(y, p >= 0.5)), auc=float(roc_auc_score(y, p)) if len(set(y)) > 1 else None,
                   logLoss=float(losses(task, df).mean()), baseRate=float(y.mean()))
    else:
        mse = float(((y - p) ** 2).mean())
        ref = 0.0 if task == "abnormal_return" else float(np.mean(y))  # zero move / the average size
        out.update(rmse=float(np.sqrt(mse)), mae=float(np.abs(y - p).mean()),
                   r2OutOfSample=float(1 - mse / ((y - ref) ** 2).mean()))
        ics = [spearmanr(g["y"], g["pred"]).statistic for _, g in df.groupby("date") if len(g) >= 10 and g["pred"].nunique() > 1]
        out["rankCorrelation"] = float(np.nanmean(ics)) if ics else None  # average same-day rank correlation (information coefficient)
    return out


def diebold_mariano(task: str, a: pd.DataFrame, b: pd.DataFrame, lag: int = 5) -> dict:
    """Is model a's loss different from model b's? Loss difference averaged per day, Newey-West variance.
    Negative meanDiff = a has the smaller loss (a is better)."""
    from scipy.stats import norm
    m = a[["symbol", "date"]].copy()
    m["d"] = losses(task, a) - losses(task, b)
    d = m.groupby("date")["d"].mean().sort_index().to_numpy()
    n = len(d)
    if n < 10:
        return {"days": n, "meanDiff": None, "stat": None, "p": None}
    dc = d - d.mean()
    var = (dc @ dc) / n
    for k in range(1, lag + 1):
        var += 2 * (1 - k / (lag + 1)) * (dc[k:] @ dc[:-k]) / n
    stat = d.mean() / np.sqrt(var / n) if var > 0 else 0.0
    return {"days": n, "meanDiff": float(d.mean()), "stat": float(stat), "p": float(2 * (1 - norm.cdf(abs(stat))))}


def event_study(panel: pd.DataFrame) -> dict:
    """Descriptive only: average return vs NIFTY on the news day (t) and the next day (t+1)."""
    p = panel.copy()
    p["bucket"] = np.select([p["hasNews"] == 0, p["newsMean"] <= -0.2, p["newsMean"] >= 0.2], ["no_news", "negative", "positive"], "neutral")
    out = {}
    for b, g in p.groupby("bucket"):
        row = {"stockDays": int(len(g))}
        for col, name in (("abn1", "sameDay"), ("abnNext", "nextDay")):
            x = g[col].dropna().to_numpy()
            se = x.std(ddof=1) / np.sqrt(len(x)) if len(x) > 1 else None
            row[name] = {"meanPct": float(100 * x.mean()), "ci95Pct": [float(100 * (x.mean() - 1.96 * se)), float(100 * (x.mean() + 1.96 * se))] if se else None}
        out[b] = row
    return out


MIN_NEWS, CLEAR, MOVE, MIN_CASES = 3, 0.2, 0.25, 30  # as on the News impact page (backend news.service.js)


def sector_correlation(g: pd.DataFrame, draws: int) -> dict:
    """Rank correlation between mood and move over all sector-days with enough headlines (clear or not). 0 = no relation."""
    out = {"cases": int(len(g))}
    for col, name in (("same", "sameDay"), ("nxt", "nextDay")):
        if len(g) < MIN_CASES:
            out[name] = None
            continue
        days = [d[["mood", col]].to_numpy() for _, d in g.groupby("date")]
        rng = np.random.default_rng(0)
        rho = lambda parts: float(pd.DataFrame(np.vstack(parts)).corr("spearman").iloc[0, 1])  # noqa: E731
        boot = [rho([days[k] for k in rng.integers(0, len(days), len(days))]) for _ in range(min(draws, 500))]
        out[name] = {"rho": rho(days), "ci95": [float(x) for x in np.nanpercentile(boot, [2.5, 97.5])]}
    return out


def sector_record(panel: pd.DataFrame, sector_of: dict[str, str], draws: int = 2000) -> dict:
    """Share of clear cases where a sector's mood and its move vs the NIFTY 50 had the same sign. byChance: the share expected if
    the two were unrelated, given how often each was good and up. The 95 % range redraws whole days, because sectors move together."""
    p = panel.assign(sector=panel["symbol"].map(sector_of)).dropna(subset=["sector"])
    p = p.assign(scoreSum=p["newsMean"] * p["newsCount"])
    g = p.groupby(["sector", "date"]).agg(n=("newsCount", "sum"), score=("scoreSum", "sum"), same=("abn1", "mean"), nxt=("abnNext", "mean"),
                                          stocks=("symbol", "size")).reset_index()
    g = g[(g["stocks"] >= 2) & (g["n"] >= MIN_NEWS)]
    g0 = g = g.assign(mood=g["score"] / g["n"])
    g = g[g["mood"].abs() >= CLEAR]
    out = {"bySector": [], "correlation": sector_correlation(g0, draws)}
    for col, name in (("same", "sameDay"), ("nxt", "nextDay")):
        c = g[100 * g[col].abs() >= MOVE]
        good, up = c["mood"] > 0, c[col] > 0
        hit = (good == up).astype(float)
        r = {"cases": int(len(c)), "needed": MIN_CASES, "same": None, "byChance": None, "ci95": None}
        if len(c) >= MIN_CASES:
            by_day = pd.DataFrame({"h": hit, "d": c["date"]}).groupby("d")["h"].agg(["sum", "size"]).to_numpy()
            pick = np.random.default_rng(0).integers(0, len(by_day), (draws, len(by_day)))
            rates = by_day[pick, 0].sum(1) / by_day[pick, 1].sum(1)
            r.update(same=int(hit.sum()), byChance=float(good.mean() * up.mean() + (1 - good.mean()) * (1 - up.mean())),
                     ci95=[float(x) for x in np.percentile(rates, [2.5, 97.5])])
        out[name] = r
        for s, h in hit.groupby(c["sector"]):
            if len(h) >= MIN_CASES:
                out["bySector"].append({"sector": s, "when": name, "cases": int(len(h)), "same": int(h.sum())})
    return out


def holm(p: list[float | None]) -> list[float | None]:
    """Holm correction: keeps the chance of any false "clear" result at 5 % over all tests made."""
    order = sorted((i for i, x in enumerate(p) if x is not None), key=lambda i: p[i])
    out, top = [None] * len(p), 0.0
    for rank, i in enumerate(order):
        top = max(top, min(1.0, (len(order) - rank) * p[i]))
        out[i] = top
    return out


# ---------------------------------------------------------------- daily table (for the news pages)
def write_daily(db, news_daily: pd.DataFrame) -> int:
    """Headline count and mean sentiment per company per trading day → Mongo newsdaily (date as YYYY-MM-DD)."""
    from pymongo import ReplaceOne
    db["newsdaily"].create_index([("symbol", 1), ("date", 1)], unique=True)
    keep = {(r["symbol"], r["date"]) for r in news_daily.to_dict("records")}  # a re-match can remove a link: its old day goes too
    stale = [d["_id"] for d in db["newsdaily"].find({}, {"symbol": 1, "date": 1}) if (d["symbol"], d["date"]) not in keep]
    if stale:
        db["newsdaily"].delete_many({"_id": {"$in": stale}})
    ops = [ReplaceOne({"symbol": r["symbol"], "date": r["date"]}, {**r, "newsCount": int(r["newsCount"])}, upsert=True)
           for r in news_daily.to_dict("records")]
    for i in range(0, len(ops), 1000):  # nothing to write is fine: range is empty
        db["newsdaily"].bulk_write(ops[i:i + 1000], ordered=False)
    return len(ops)


def daily(write_db: bool) -> dict:
    """Only the per-day table, without the impact test (used by the daily news refresh)."""
    articles = load_articles()
    start = articles["seenAt"].min().tz_convert("Asia/Kolkata").tz_localize(None).normalize()
    from src.core.db import HISTORICAL_PRICES, get_db
    db = get_db()
    days = pd.DatetimeIndex(sorted(pd.Timestamp(d).tz_localize(None).normalize() for d in
                                   db[HISTORICAL_PRICES].distinct("date", {"meta.symbol": MARKET, "date": {"$gte": start.to_pydatetime()}})))
    nd = daily_news(articles, days)
    nd = nd.assign(date=nd["date"].dt.strftime("%Y-%m-%d"))
    nd.to_parquet(NEWS / "daily_sentiment.parquet", index=False)
    return {"companyDays": int(len(nd)), "written": write_daily(db, nd) if write_db else 0}


# ---------------------------------------------------------------- run
def run(write_db: bool) -> dict:
    from src.news.aliases import NAMES
    articles, first, last = load_history()
    window_start = first + pd.Timedelta(days=7)
    prices = load_prices(sorted(NAMES), window_start - pd.Timedelta(days=120))
    days = pd.DatetimeIndex(sorted(prices[prices.symbol == MARKET]["date"].unique()))
    news = daily_news(articles, days)
    panel = build_panel(prices, news, window_start)
    panel = panel[panel["date"] <= last]  # later days have prices but no collected news
    months = panel["date"].dt.to_period("M").nunique()
    info = {"window": {"from": str(panel["date"].min().date()), "to": str(panel["date"].max().date()), "months": int(months),
                       "stocks": int(panel["symbol"].nunique()), "stockDays": int(len(panel)),
                       "stockDaysWithNews": int(panel["hasNews"].sum()), "articles": int(articles["url"].nunique()), "links": int(len(articles))},
            "source": "gdelt", "dataCheck": check_history(articles, first, last), "eventStudy": event_study(panel), "sectorRecord": sector_record(panel, _sectors())}
    log.info("panel: %s", json.dumps(info["window"]))
    if months <= MIN_TRAIN_MONTHS:
        raise RuntimeError(f"only {months} months of news: need more than {MIN_TRAIN_MONTHS} for a walk-forward test")

    results, comparisons = {}, {}
    for task in TASKS:
        for family in MODEL_LABELS:
            preds = {fs: walk_forward(panel, task, family, feats)
                     for fs, feats in (("price", PRICE_FEATURES), ("price_news", PRICE_FEATURES + NEWS_FEATURES))}
            for fs, df in preds.items():
                news_rows = df[df["hasNews"] > 0]
                results[(task, family, fs)] = {"all": score(task, df), "newsDays": score(task, news_rows) if len(news_rows) > 50 else None}
            comparisons[(task, family)] = {"all": diebold_mariano(task, preds["price_news"], preds["price"]),
                                           "newsDays": diebold_mariano(task, preds["price_news"][preds["price_news"].hasNews > 0],
                                                                       preds["price"][preds["price"].hasNews > 0]),
                                           **{k: diebold_mariano(task, preds[fs], preds[fs].assign(pred=preds[fs]["naive"]))
                                              for k, fs in (("newsVsNaive", "price_news"), ("priceVsNaive", "price"))}}
            results[(task, family, "price_news")]["naive"] = score(task, preds["price_news"].assign(pred=preds["price_news"]["naive"]))
            results[(task, family, "price_news")]["settings"] = {str(k): v for k, v in preds["price_news"].groupby(preds["price_news"]["date"].dt.strftime("%Y-%m"))["setting"].first().items()}
            info["testPeriod"] = {"from": str(preds["price"]["date"].min().date()), "to": str(preds["price"]["date"].max().date()),
                                  "days": int(preds["price"]["date"].nunique()), "rows": int(len(preds["price"]))}
            log.info("%s / %s: price %s | price+news %s | DM %s", task, family, json.dumps(results[(task, family, "price")]["all"]),
                     json.dumps(results[(task, family, "price_news")]["all"]), json.dumps(comparisons[(task, family)]["all"]))
    for part in ("all", "newsDays", "newsVsNaive", "priceVsNaive"):
        for cmp, p in zip(comparisons.values(), holm([c[part]["p"] for c in comparisons.values()])):
            cmp[part]["pHolm"] = p
    return _store(results, comparisons, info, write_db)


def _sectors() -> dict[str, str]:
    from src.core.db import get_db
    from src.news.sectors import company_sectors
    return company_sectors(get_db())


def _verdict(cmp: dict) -> str:
    """Plain answer per task: news helps only if price+news has the lower loss at (corrected) p < 0.05."""
    if cmp["p"] is None:
        return "not_enough_data"
    if cmp.get("pHolm", cmp["p"]) < 0.05:
        return "news_helps" if cmp["meanDiff"] < 0 else "news_hurts"
    return "no_clear_difference"


def _store(results: dict, comparisons: dict, info: dict, write_db: bool) -> dict:
    flat = {}
    for (task, family, fs), r in results.items():
        for k, v in r["all"].items():
            if isinstance(v, (int, float)) and v is not None:
                flat[f"{task}_{family}_{fs}_{k}"] = v
    run_id = mlflow_log("econex-m7-news-impact", f"impact-{VERSION}",
                        {"version": VERSION, "minTrainMonths": MIN_TRAIN_MONTHS, "priceFeatures": PRICE_FEATURES,
                         "newsFeatures": NEWS_FEATURES, "window": info["window"]}, flat, tags={"module": "M7"})
    docs, verdicts = [], {}
    for (task, family), cmp in comparisons.items():
        verdicts[f"{task}/{family}"] = {"all": _verdict(cmp["all"]), "newsDays": _verdict(cmp["newsDays"]),
                                         "vsNaive": _verdict(cmp["newsVsNaive"]).replace("news_helps", "beats_naive").replace("news_hurts", "worse_than_naive")}
        for fs in ("price", "price_news"):
            docs.append({"module": "M7", "task": "news_impact", "taskLabel": TASKS[task][0], "target": task,
                         "model": f"{family}_{fs}", "modelLabel": f"{MODEL_LABELS[family]} · {'price + news' if fs == 'price_news' else 'price only'}",
                         "family": family, "featureSet": fs, "version": VERSION, "results": results[(task, family, fs)],
                         "comparison": cmp if fs == "price_news" else None, "verdict": verdicts[f"{task}/{family}"] if fs == "price_news" else None,
                         "selected": False, "mlflowRunId": run_id, "trainedAt": now(), **info})
    if write_db:
        from src.core.db import get_db
        db = get_db()
        save_evaluations(db, docs)
        best = comparisons[("abnormal_return", "linear")]["all"]
        register("news-impact", VERSION, "News impact (price vs price + news)",
                 {"dmStat": best["stat"] if best["stat"] is not None else float("nan")}, run_id, stage="research")
    log.info("verdicts: %s", json.dumps(verdicts))
    return {"window": info["window"], "verdicts": verdicts, "sectorRecord": info["sectorRecord"], "eventStudy": info["eventStudy"]}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Module 7 news impact")
    ap.add_argument("what", choices=["run", "daily"])
    ap.add_argument("--no-db", action="store_true")
    a = ap.parse_args()
    out = run(not a.no_db) if a.what == "run" else daily(not a.no_db)
    log.info("done: %s", json.dumps(out, default=str)[:3000])


if __name__ == "__main__":
    main()
