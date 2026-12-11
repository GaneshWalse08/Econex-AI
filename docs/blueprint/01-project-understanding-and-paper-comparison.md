# 01 — Project Understanding & Original Paper Comparison

## 1. Project understanding (from scratch)

### 1.1 The problem

Indian retail investors who care about sustainability have three problems at once.

1. **They lack an integrated view.** Price data sits in a broker app. ESG disclosures sit in 100-page BRSR PDFs. News sits on publisher websites. Nobody joins these sources for the investor.
2. **ESG numbers cannot be trusted at face value.** Disclosures are self-reported, units vary, and many fields are missing. Companies also make broad green claims ("carbon neutral by 2030") that their own disclosed metrics may not support. That is the greenwashing problem.
3. **Recommendations are not personal.** A "top ESG stocks" list ignores the investor's budget, horizon, risk capacity, sector preferences and existing holdings.

### 1.2 What ECONEX AI is

ECONEX AI is one platform that answers a chain of questions. Each answer feeds the next question.

```
What is the market doing?            → Market Intelligence (M1, M2, M18)
Which companies are sustainable?     → ESG Scoring + Reliability + Greenwashing + Controversies (M3, M5, M20, M21)
Are they financially sound?          → Fundamentals + Financial Quality Score (M2)
What is the news saying?             → News NLP + Macro Events (M6, M8)
Could that news/market move prices?  → News-Impact + Forecasting + Volatility (M7, M17, M18)
Who is this investor?                → Investor Profiling (M9)
What fits this investor?             → Personalized Recommendations (M10, M11, M24)
How much of each to buy?             → Portfolio Maker + Optimizer (M12, M15)
Is the portfolio good, and why?      → Analyzer + Verdict + Trade-off (M13, M14, M22)
When should it change?               → Predictive Rebalancing + What-if (M16, M23)
Is the investor on track for life goals? → Retirement Readiness + Monte Carlo (M19)
Explain all of this in plain language → AI Research Assistant (RAG + tools) (M25)
```

### 1.3 How the whole system works (one paragraph)

Scheduled **ingestion jobs** pull market prices (yfinance), news (GDELT/Finnhub/RSS), macro data (RBI/MOSPI/FRED) and ESG disclosures (SEBI BRSR filings). They store raw copies with provenance metadata. A **Python ML service** cleans the data, engineers features, and computes transparent ESG scores, reliability scores, greenwashing evidence, sentiment, forecasts and volatility. It runs trained, versioned models. Expensive predictions run in **batch** and are stored in MongoDB. Cheap, user-specific calculations (optimization, Monte Carlo, portfolio metrics) run **on demand**. A **Node/Express backend** owns users, profiles, portfolios and authorization, and orchestrates calls to the ML service. A **React frontend** shows everything with charts and data timestamps. An **LLM layer** explains results. It retrieves evidence (RAG) and calls the platform's own deterministic tools, so every number in an explanation comes from the platform and not from the LLM.

### 1.4 Integration example (the "golden path")

1. User registers and completes onboarding: ₹2,00,000 budget, ₹10,000/month, long horizon, moderate risk, prefers IT and renewables, Environmental-priority ESG, excludes tobacco.
2. The **Investor Profiling** module turns the answers into a structured profile and constraints, such as max 15% per stock and max 35% per sector.
3. The **Recommendation engine** filters the universe by those constraints. It then ranks the survivors on four scores: ESG (E-weighted), financial quality, risk suitability and forecast characteristics. The ESG score is discounted by low reliability or high greenwashing risk.
4. The **Portfolio Maker** sends the top-N candidates to the **Optimizer**: ESG-constrained mean-variance with sector caps. It converts the weights into whole shares at the latest available prices and reports leftover cash.
5. The **Analyzer** computes volatility, Sharpe, drawdown and sector concentration. The **Verdict** engine applies rules to those numbers and assigns a label such as "Moderately aligned". The **LLM** writes a short explanation that cites those numbers.
6. Weeks later, a nightly job detects that one holding's governance score dropped and a controversy appeared. **Predictive Rebalancing** re-optimizes and proposes a swap with cost and risk impact. It never trades.

---

## 2. Original paper vs ECONEX AI

### A. What the original paper implemented

| Component | What was built (as described) |
|---|---|
| Data management | MongoDB store for stock and ESG data |
| Market data | yfinance, several timespans (1 month / 1 year / max), index tracking, % change |
| Green news | Finnhub API, ESG/green news, cached 4 hours |
| Stock details | Company name, industry, country, exchange, ESG scores; cached |
| ESG score analysis | Text processing with tokenization, stopword removal and keyword frequency → "green tokens", "Green Score", "Green Focus" |
| Real-time updates | Values refreshed every 30 s (from Yahoo, which is in practice delayed) |
| Greenwashing | Compared company statements against a "curated dataset" |
| Aggregated news | NLTK + Goose content extraction, keyword frequency |
| Caching | News 4 h, stock data 2 min, values 30 s |
| Flow chart (Fig. 1) | News API → FinBERT sentiment; Yahoo → combined ESG score; Call transcript → greenwash score; weighted average → "new score" |
| UI | GreenStock Investment pages: stock detail with 5 circular scores (Green, E, S, G, GreenWash), track list, news feed, about page, price chart |
| Future scope | ML prediction of ESG scores, deep learning / graph models, non-English reports, regulatory alignment, dashboards |

### B. Limitations of the existing implementation

1. **Keyword frequency is not ESG performance.** Counting green words measures how much a company *talks* about sustainability, not how it *performs*. It can even reward greenwashing.
2. **The scoring is not transparent.** The paper does not specify the weights, normalization, treatment of missing data, or industry adjustment behind the E/S/G and weighted "new score".
3. **The greenwashing method is underspecified.** The "curated dataset" is not described. There is no labelled evaluation, no precision/recall, and no check of claims against evidence.
4. **There is no quantitative evaluation.** The results section reports only qualitative user feedback, with no metrics, baselines or ablations.
5. **FinBERT appears only in the flow chart.** The methodology text describes NLTK keyword methods. FinBERT is not evaluated against any baseline.
6. **"Real-time" is overstated.** Yahoo Finance data is unofficial and typically delayed, and polling every 30 s does not make it live.
7. **There is no personalization.** The paper has no investor profile, no risk tolerance, no budget and no horizon.
8. **There are no portfolios.** It has no allocation, optimization, risk metrics, backtesting or rebalancing.
9. **There is no forecasting or risk modelling.** ESG prediction is listed only as future scope.
10. **Data quality is not addressed.** The conclusion itself names inconsistent data quality as the main barrier, but the system has no mechanism that measures it.
11. **The market focus is unclear.** The screenshots show US tickers (TSLA, AAPL, JNJ, TSM). There is no Indian or BRSR grounding.
12. **The reference list has quality issues.** Some references, for example [12] and [21], are about education quality assurance and are unrelated to ESG. Several entries lack venue details. ECONEX's literature review will rebuild the reference set from verified sources.

### C. Features ECONEX AI retains

- MongoDB as the primary operational store.
- yfinance as the prototyping market data source, labelled honestly as delayed and for research use.
- Finnhub as one of the news sources.
- Green news retrieval and aggregation.
- Stock details and price history over multiple timeframes.
- E/S/G pillar scores plus an overall ESG score.
- Greenwashing detection as a first-class module.
- NLP preprocessing (tokenization, stopwords, keyword features). These are kept as *baseline features*, not as the final score.
- Caching with source-appropriate TTLs.
- FinBERT, used for financial sentiment (as in Fig. 1) and properly evaluated.

### D. Features ECONEX AI improves

| Original | ECONEX improvement |
|---|---|
| Keyword "Green Score" | Indicator-based ESG score from **SEBI BRSR quantitative disclosures** (emissions, energy, water, waste, workforce, board). Industry-relative normalization, explicit weights and treatment of missing data. Keyword "Green Focus" is kept as a separate *disclosure-emphasis* indicator, never mixed into performance. |
| Opaque weighted average | Every score is decomposed down to indicator level. Weights are configurable and versioned, and a confidence value is stored with the score. |
| Curated-list greenwashing | Pipeline of claim detection → claim specificity → evidence retrieval → NLI verification → metric-consistency checks against BRSR numbers. The output is a *risk level with evidence*, never an accusation. |
| FinBERT in diagram only | VADER vs FinBERT vs fine-tuned DistilBERT, evaluated on labelled financial sentiment data. |
| "Real-time" every 30 s | Freshness label (`DELAYED`/`EOD`), last-update timestamp, provider name. Redis TTL caching and BullMQ scheduled refresh. |
| US-centric demo | India-first universe (NSE `.NS` tickers, NIFTY/SENSEX/sector indices) in a market-extensible design. |

### E. Completely new modules

Investor profiling (M9). Personalized recommendations (M10/11). Portfolio maker (M12). Analyzer (M13). Verdict (M14). Optimizer (M15). Predictive rebalancing (M16). ML/DL price forecasting (M17). Volatility and regime detection (M18). Retirement planner with Monte Carlo (M19). ESG data reliability engine (M20). Controversy early warning (M21). ESG–financial trade-off analyzer (M22). What-if simulator (M23). Preference learning (M24). RAG research assistant (M25). Macro event analyzer (M8). News-to-stock impact prediction (M7). MLOps (MLflow/DVC).

### F. Additional ML/DL algorithms

Regression (Linear, Ridge, RF, XGBoost, LightGBM, CatBoost). Sequence models (LSTM, GRU, CNN-LSTM, optional Temporal Fusion Transformer). Statistical models (ARIMA, ETS, GARCH, EWMA). Unsupervised models (K-Means, GMM, Gaussian HMM, hierarchical clustering, Isolation Forest). NLP (TF-IDF + LR/SVM, VADER, FinBERT, DistilBERT/BERT fine-tuning, zero-shot NLI, Sentence-Transformers, DeBERTa NLI). Optimization (MVO, GMV, Max-Sharpe, Risk Parity, ESG/sector/turnover-constrained convex programs). Simulation (Monte Carlo, bootstrap). Explainability (SHAP, PDP, conformal prediction intervals). Detail in [04](04-ml-model-roadmap.md).

### G. Measurable research contributions

Ten contributions, each tied to a falsifiable experiment with a baseline (see [11](11-research-contributions.md)). The headline ones:

1. A transparent, industry-relative ESG score built from BRSR, with a *separate* reliability score. The experiment measures rank stability under missing-data treatments and compares against the paper's keyword Green Score.
2. Evidence-based greenwashing risk. The experiment compares the keyword/rule baseline against the NLI evidence pipeline on a hand-annotated Indian claim set (precision/recall/F1, Cohen's κ).
3. Whether news features add forecast skill beyond price-only models on Indian equities. The test is walk-forward with a Diebold–Mariano test. A negative result is an acceptable outcome.
4. The cost of ESG constraints, measured out of sample: Sharpe, drawdown and turnover as functions of the ESG threshold.
