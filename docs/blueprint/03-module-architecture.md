# 03 — Complete Feature / Module Architecture

> **Scope update (2026-12-13):** the project now has exactly 10 modules: market dashboard, stock intelligence, ESG scoring, ESG prediction, greenwashing, news sentiment, news impact, recommendations, portfolio optimizer and RAG assistant. Anything else described below is **out of scope and will not be built**: macro events, controversies tracker, forecasting as its own module, predictive rebalancing, what-if simulator, retirement planner, and a separate trade-off optimizer. See [13-ten-module-alignment.md](13-ten-module-alignment.md).


The same template is used for each module: **Purpose · Inputs · Processing · Outputs · Depends on → Feeds · Frontend · Backend · ML/AI · Tier**.
Page names refer to the 30 pages in [08](08-frontend-architecture.md). `svc` means a backend service file and `ml` means an ml-service package.

---

### M1 — Market Intelligence Dashboard
- **Purpose:** first screen after login, showing the state of the market plus personalised entry points.
- **Inputs:** index and universe OHLCV (yfinance `^NSEI`, `^BSESN`, `^CRSLDX` NIFTY 500, sector indices such as `^CNXIT` and `^NSEBANK`; VERIFY each symbol), news, ESG ranks, the user's watchlist and portfolios, the latest regime.
- **Processing:** % change = (last − prevClose)/prevClose × 100. Gainers, losers and most-active (by volume and by value) are computed over the *configured universe*. Breadth and advance/decline also use the universe, labelled "Universe breadth", because the full exchange breadth needs licensed data. Sector performance is the cap-weighted or equal-weighted universe return per sector, or the sector index where one exists. Volatility is India VIX (`^INDIAVIX`, VERIFY) or the 20-day realised volatility of NIFTY.
- **Outputs:** `MarketSnapshots` document plus a DTO with `as_of`, `provider` and `freshness`.
- **Depends on → feeds:** ingestion jobs → M10 (personalised cards), M18 (regime badge).
- **Frontend:** Dashboard, Market Overview, Gainers/Losers. **Backend:** `market.service`, `market.refresh` job, Socket.IO `market` room. **ML:** none (deterministic). **Tier:** ESSENTIAL.

### M2 — Stock Intelligence
- **Purpose:** deep page for one company.
- **Inputs:** `Companies`, `HistoricalPrices`, `FinancialFundamentals` (yfinance statements where available, plus manual/annual-report enrichment), ESG, news, predictions.
- **Processing:** technical indicators are computed in Python (`ml/features/technical.py`): SMA 20/50/100/200, EMA 12/26, RSI-14 (Wilder), MACD (12,26,9), Bollinger (20, 2σ), ATR-14, volume MA, crossovers, and pivot/fractal support-resistance. Period returns cover 1W through Max, plus the drawdown series. A **Financial Quality Score** (see [10 §2](10-math-financial-methodology.md)) is computed sector-relative.
- **Outputs:** stock DTO, indicator series, plain-language indicator explanations (templated, not LLM-generated).
- **Feeds:** M10, M12, M13, M17.
- **Frontend:** Stock Explorer, Stock Details (candles + volume via Lightweight Charts; RSI, MACD and drawdown via Recharts). **Backend:** `stock.service`. **ML:** deterministic feature code, shared with M17 so that the training and serving features are identical. **Tier:** ESSENTIAL.

### M3 — ESG Intelligence & ESG-aware Ranking
- **Purpose:** transparent ESG performance scores and rankings. This is the core continuation of the original paper.
- **Inputs:** BRSR quantitative indicators per company-year (`ESGMetrics`), sector map, controversy signals (M21), the reliability score (M20, shown alongside but not blended in).
- **Processing:** indicator normalization (intensity per ₹ crore revenue, unit harmonization) → industry-relative percentile scoring with direction handling → pillar aggregation with weight renormalization over available indicators → controversy deduction (capped) → overall ESG = 0.35E + 0.30S + 0.35G (configurable, versioned `ESGMethodology` config) → completeness, confidence and rank tables. Full maths in [10 §1](10-math-financial-methodology.md).
- **Outputs:** `ESGScores` document (company, year, pillars, indicator breakdown, methodology version, completeness, confidence), plus rankings (overall, pillar, sector, improvement, controversy, ESG×Financial quadrant).
- **Feeds:** M4 (labels), M10, M12, M13, M15, M22.
- **Frontend:** ESG Rankings, ESG Company Details. **Backend:** `esg.service`. **ML:** `ml/esg/scoring.py` (deterministic). **Tier:** ESSENTIAL.

### M4 — ESG Score Prediction
- **Purpose:** forecast next-period E, S, G and overall scores.
- **Inputs:** the company's score history and indicators up to year *t*, financial ratios, sector, news-sentiment aggregates for year *t*, and controversy counts.
- **Processing:** panel dataset of (company, year) rows; target = score at *t+1*; chronological split by reporting year. Baselines are persistence (score_t+1 = score_t) and Ridge; then RF, XGBoost, LightGBM and CatBoost; LSTM only if the history depth justifies it (see the feasibility note). Intervals come from conformal prediction or quantile regression.
- **Outputs:** predicted pillar and overall scores, interval, SHAP top features, model version.
- **Feasibility note:** BRSR has been mandatory for the top 1,000 listed companies only since FY2022-23 (voluntary in FY2021-22; VERIFY). That gives each company about 3–4 annual points, so the panel is roughly 150 × 3 rows. The **honest expectation** is that tree models may not beat persistence. The LSTM is downgraded to `RESEARCH-EXT` unless a longer licensed history becomes available. This is reported as a finding, not hidden.
- **Frontend:** ESG Company Details (forecast tab). **Tier:** ADVANCED.

### M5 — Greenwashing Detection & Claim Verification
- **Purpose:** flag environmental claims that are vague, unsupported or contradicted, with evidence.
- **Inputs:** BRSR PDFs, sustainability and annual reports, press releases and news (stored as files plus extracted text).
- **Processing pipeline:**
  1. PDF → text (PyMuPDF), with OCR fallback flagged.
  2. Sectioning and sentence splitting.
  3. **Claim detection:** a binary classifier for environmental claims (TF-IDF+LR baseline → ClimateBERT/DistilBERT fine-tuned on `climatebert/environmental_claims`).
  4. **Claim category:** zero-shot NLI over 9 labels, later fine-tuned on annotated data.
  5. **Specificity:** vague vs specific (classifier on the `climate_specificity` dataset plus rules such as "has a number, a year, a baseline, a scope").
  6. **Evidence retrieval:** Sentence-Transformer search over the same company's documents and BRSR metrics.
  7. **Verification:** NLI (DeBERTa-v3 MNLI/FEVER) → entails / contradicts / neutral.
  8. **Metric consistency:** rules check the claim against numbers. For example, a claim of "reduced emissions" is tested against Scope 1+2 intensity YoY in BRSR, and "100% renewable" against the renewable share.
  9. **Risk score:** a transparent combination of vagueness, lack of evidence, contradictions and metric inconsistency → Low / Moderate / High concern / Insufficient evidence.
- **Outputs:** `GreenwashingClaims` documents carrying the claim, category, source document and page, the supporting and contradicting evidence spans, risk, confidence and explanation.
- **Guardrail:** the UI wording is "potential concern based on available evidence". The system makes no fraud or legal allegation.
- **Frontend:** Greenwashing Analyzer (company view plus ad-hoc text analysis). **Tier:** ESSENTIAL (baseline + NLI). The fine-tuned category classifier is ADVANCED.

### M6 — News Intelligence & Sentiment
- **Inputs:** GDELT DOC API, Finnhub, publisher RSS feeds (headline, summary, link), NSE/BSE corporate announcements, RBI press releases.
- **Processing:** fetch → URL/SimHash dedupe → entity linking (alias dictionary per company plus spaCy NER) → sector mapping → category (zero-shot first, then fine-tuned BERT on annotated data) → sentiment (VADER baseline, FinBERT, fine-tuned DistilBERT) → relevance score (entity salience plus title mention) → event extraction (rule + zero-shot types: earnings, M&A, regulatory, rating change, controversy).
- **Outputs:** `NewsArticles` and `NewsSentiment` documents. Full text is stored only where the licence allows; otherwise the system keeps metadata, summary and link.
- **Feeds:** M7, M8, M10, M16, M21, M25.
- **Frontend:** News Intelligence with filters. **Tier:** ESSENTIAL.

### M7 — News-to-Stock Impact Prediction
- **Purpose:** test whether news features add predictive information about forward returns and volatility.
- **Inputs:** daily news aggregates per stock (sentiment mean/max/min, count, category one-hots, ESG flag), timestamp-aligned. An article published after 15:30 IST counts toward the *next* session. Price/technical features, market and sector returns, macro features.
- **Targets:** abnormal return r_i − β·r_m over 1, 5 and 20 sessions, direction, and forward realised volatility.
- **Models:** LR/logistic → RF → XGBoost/LightGBM → LSTM/CNN-LSTM over fused sequences.
- **Key experiment:** price-only vs price+news using the same model and folds (see [11](11-research-contributions.md)).
- **Outputs:** expected abnormal return, direction probability, volatility estimate, SHAP news contribution, interval. Labelled as *association, not causation*.
- **Tier:** ADVANCED.

### M8 — Macro Event Analyzer
- **Inputs:** RBI policy statements and press releases, MOSPI CPI/GDP releases, Union Budget date, FRED series (Fed funds, Brent), USD/INR (yfinance `INR=X`), and a manually curated event calendar for historical analogues.
- **Processing:** event classification (zero-shot → rules), entity and figure extraction (repo rate value and change), event→sector mapping table (versioned and documented), and an **event study**: abnormal returns of sector indices over windows [−1, +1] and [0, +5] around past analogous events, with t-statistics and confidence intervals.
- **Outputs:** `MacroEvents` documents with historical reaction distribution, affected sectors and confidence. The UI separates **Confirmed announcement**, **Historical evidence** and **Scenario/LLM interpretation**.
- **Tier:** ADVANCED (the event study itself is ESSENTIAL-light).

### M9 — Investor Profiling
- **Inputs:** an onboarding questionnaire with 10–12 items covering budget, horizon, loss tolerance, reaction to a −20% drawdown, income stability, liquidity needs, experience, ESG pillar priority, sectors and exclusions.
- **Processing:** a transparent points-based score of **risk capacity** (objective: horizon, liquidity, income stability) and **risk willingness** (attitudinal). Final category = the more conservative of the two. That prevents an investor with low capacity from being labelled aggressive. Age is never used alone.
- **Outputs:** `InvestorProfiles` document with category, scores, constraints (max per stock, max per sector, min ESG, max drawdown tolerance) and the derived target volatility band.
- **Frontend:** Onboarding wizard, Settings. **Tier:** ESSENTIAL.

### M10 / M11 — Personalized Recommendations & Results
- **Processing:** the six-stage pipeline (universe filter → financial screen → ESG screen → risk suitability as a **hard constraint** → preference match → weighted rank). Weights are 25/25/20/15/10/5 and configurable. An ESG adjustment applies: ESG_eff = ESG × g(reliability) × (1 − greenwash penalty). Each item carries its component scores, so the reason it ranks where it does is computable.
- **Outputs:** `Recommendations` document (user, profile snapshot hash, model versions, ranked items with component scores, reasons, risks). The cache key includes the profile hash and the model version.
- **Frontend:** Recommendations (by category), Recommendation Comparison (side-by-side, up to 4). **Tier:** ESSENTIAL.

### M12 — Personalized Portfolio Maker
- **Processing:** an 8-step wizard → candidate set from M10 → M15 optimizer → discrete allocation into whole shares at the latest available price (greedy residual or MILP) → leftover cash → metrics (M13) → explanation.
- **Outputs:** `Portfolios` and `PortfolioAssets` documents (the `source: "ai" | "manual"` field records the origin).
- **Frontend:** Portfolio Maker, My Portfolios. **Tier:** ESSENTIAL.

### M13 — Portfolio Analyzer
- **Metrics:** invested value, current value, realized and unrealized P&L, absolute return, CAGR, **XIRR** (dated cash flows from `PortfolioTransactions`), annualized volatility, Sharpe, Sortino (with the risk-free rate documented, e.g. the 91-day T-bill yield from RBI), max drawdown, beta vs NIFTY 50, correlation matrix, turnover, HHI concentration, sector weights, weighted ESG and pillar exposure, ESG contribution per stock, and greenwashing and reliability exposure.
- **Tier:** ESSENTIAL.

### M14 — AI Portfolio Verdict
- **Processing:** a deterministic rule table maps metrics to labels. For example, a sector weight above 40% gives *High concentration risk*; portfolio volatility above the profile's band gives *Risk mismatch*; weighted ESG below the threshold gives *Weak ESG alignment*; the overall label comes from a scored rubric. The LLM receives only the computed facts and writes the prose. A post-check rejects any number not present in the facts.
- **Outputs:** `PortfolioAnalyses.verdict` with label, triggered rules and explanation. **Tier:** ESSENTIAL (rules) / ADVANCED (LLM prose).

### M15 — Portfolio Optimizer
- **Algorithms:** equal weight, MVO, GMV, Max-Sharpe, Risk Parity, ESG-constrained, sector-constrained, long-only, transaction-cost-aware (L1 turnover penalty). Covariance uses Ledoit-Wolf shrinkage.
- **Evaluation:** rolling out-of-sample backtest with monthly rebalancing, net of costs, against the NIFTY 50 and equal-weight benchmarks.
- **Tier:** ESSENTIAL.

### M16 — Predictive Rebalancing ("Deep Asset Reweighting")
- **Processing:** triggers (drift beyond band, ESG drop of more than X points, new controversy above severity threshold, forecast volatility jump, regime change, concentration breach) → candidate replacements from the same or an eligible sector → re-optimize with turnover penalty → **accept the proposal only if** the improvement in the objective exceeds the estimated cost plus a margin → report per-asset deltas and the ESG, risk and return impact.
- **Evaluation:** static buy-and-hold vs calendar rebalance vs trigger-based predictive rebalance, net of costs.
- **Guardrail:** proposals and simulations only. The system never trades. **Tier:** ADVANCED.

### M17 — ML/DL Stock Forecaster
- **Targets:** forward log-returns at h = 1, 5 and 20 sessions, and direction. Price = P_t·exp(r̂), shown only alongside its interval.
- **Models:** naive (r̂ = 0), historical mean, ARIMA, ETS, Linear, RF, XGBoost, LightGBM, LSTM, GRU, CNN-LSTM, and TFT as RESEARCH-EXT.
- **Evaluation:** expanding-window walk-forward. Scalers are fitted per fold on training data only. Metrics are MAE, RMSE and directional accuracy, plus a Diebold–Mariano test vs naive and a simple long/flat strategy backtest net of costs.
- **Tier:** ESSENTIAL (baselines + GBMs + LSTM) / ADVANCED (GRU, CNN-LSTM) / RESEARCH-EXT (TFT).

### M18 — Volatility & Regime Detection
- **Volatility models:** historical, EWMA (λ = 0.94), GARCH(1,1) (`arch` package), XGBoost on realized-vol features. Evaluated with QLIKE and MSE against the realized-vol proxy.
- **Regime models:** features are NIFTY 20-day return, 20-day volatility and breadth; models are K-Means, GMM and Gaussian HMM. States are *named after inspection* of their means, and validated through stability, persistence and alignment with known episodes (e.g. March 2020). Labels are presented as model states, not objective truths.
- **Tier:** ADVANCED.

### M19 — Retirement Readiness
- Deterministic corpus maths plus a 10,000-path Monte Carlo (formulas in [10 §7](10-math-financial-methodology.md)). Three scenarios, plus sensitivity to contribution and inflation. **Tier:** ESSENTIAL.

### M20 — ESG Data Reliability Engine
- **Sub-scores:** completeness, freshness (months since the period ended), assurance (none / limited / reasonable, as in BRSR Core), unit consistency, internal consistency (e.g. Scope 1+2 ≈ reported total), historical plausibility (YoY jump z-score), and source type.
- **Output:** a 0–100 **Data Reliability Score**, stored separately in `ESGDataQuality`. It is never blended into ESG performance and is used only as a confidence modifier in ranking (M10). **Tier:** ESSENTIAL.

### M21 — ESG Controversy Early Warning
- News classified into controversy types (zero-shot → fine-tuned), severity (rules on keywords such as death, fine amount and regulator, plus a classifier), entity-linked; rolling severity index per company; Isolation Forest on the news-volume and sentiment spike vector for early warning. **Tier:** ADVANCED.

### M22 — ESG–Financial Trade-off Analyzer
- Solves five portfolios on the same universe (max-ESG, max-Sharpe, min-vol, balanced, personalized). Plots the efficient frontier coloured by ESG and an **ESG-Sharpe frontier** traced by sweeping the ESG threshold. **Tier:** ADVANCED.

### M23 — What-if Simulator
- **Historical stress:** replays the 2008 GFC, the 2020 COVID crash and the 2013 taper tantrum where data exists (asset returns over the actual window).
- **Hypothetical shocks:** factor shocks (sector −X%, oil +Y%) mapped through estimated betas to sector and market factors. Profile and contribution changes are re-run through M15 and M19.
- Every scenario carries an "assumption card". **Tier:** ADVANCED.

### M24 — Preference Learning
- Explicit feedback (accept, reject, edits, pillar preferences) updates per-user weight offsets through a bounded online update. A logistic model of accept/reject on item component scores is used only with consent. The user can reset it. **Tier:** RESEARCH-EXT (with a rules-based ESSENTIAL version).

### M25 — AI Research Assistant
- RAG plus tool-calling; see [09](09-llm-rag-architecture.md). **Tier:** ESSENTIAL (tools + grounded answers) / ADVANCED (reranking, multi-step research).

### Cross-cutting — Explainability & MLOps
SHAP for tree models, permutation importance for DL, PDP plots, conformal intervals, a model card per model, MLflow runs, DVC data versions, drift monitors and a promotion gate. **Tier:** ESSENTIAL.
