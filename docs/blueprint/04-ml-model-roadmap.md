# 04 — ML/DL Model Roadmap

> **Scope update (2026-12-13):** the project now has exactly 10 modules: market dashboard, stock intelligence, ESG scoring, ESG prediction, greenwashing, news sentiment, news impact, recommendations, portfolio optimizer and RAG assistant. Anything else described below is **out of scope and will not be built**: macro events, controversies tracker, forecasting as its own module, predictive rebalancing, what-if simulator, retirement planner, and a separate trade-off optimizer. See [13-ten-module-alignment.md](13-ten-module-alignment.md).


Every model has its own dataset build script, MLflow experiment, model card (`docs/models/<model>.md`, 25-section template from Part 8), saved artifact and FastAPI endpoint.
**No metric appears in this document.** Metrics will be filled in only from logged MLflow runs.

## 1. Model inventory

| # | Model | Task | Dataset | Key features | Target | Training method | Metrics | Deployment | Frontend use | Tier |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Persistence & Ridge | ESG next-year | BRSR panel (D3) | lagged E/S/G, indicators, ratios, sector | score_{t+1} | Year-based chrono split; leave-last-year-out | MAE, RMSE, R², sector MAE | batch → `ModelPredictions` | ESG forecast tab | ESSENTIAL |
| 2 | RF / XGBoost / LightGBM / CatBoost | ESG next-year | D3 | same + YoY deltas, news aggregates | score_{t+1} (multi-output or per-pillar) | Optuna on validation year | MAE, RMSE, R², interval coverage | batch | ESG forecast tab | ADVANCED |
| 3 | LSTM | ESG temporal | D3 (needs ≥5 periods) | sequence of yearly vectors | score_{t+1} | chrono | as above | batch | — | RESEARCH-EXT |
| 4 | Rule/keyword baseline | Env-claim detection | D7 + paper keyword list | green-keyword hits | claim / not | none | P, R, F1 | online | Greenwashing analyzer | ESSENTIAL |
| 5 | TF-IDF + LR / Linear SVM | Env-claim detection | D7 (env_claims) | uni+bigram TF-IDF | binary | stratified split, grouped by doc | P, R, F1, PR-AUC | online | same | ESSENTIAL |
| 6 | DistilBERT / ClimateBERT fine-tune | Env-claim detection | D7 | tokens | binary | 3–5 epochs, early stop, 3 seeds | P, R, F1, PR-AUC | online (CPU, ONNX optional) | same | ADVANCED |
| 7 | Specificity classifier | Vague vs specific | D8 + rules | tokens; numeric/year/scope flags | binary | as above | F1 | online | claim card | ADVANCED |
| 8 | Zero-shot NLI (BART-MNLI / DeBERTa) | Claim category | D12 annotated (eval only) | claim text | 9 categories | none (zero-shot) | macro-F1 | online | claim card | ESSENTIAL |
| 9 | Sentence-Transformer + NLI (DeBERTa-v3 MNLI-FEVER) | Claim–evidence verification | D9 Climate-FEVER + D12 | (claim, evidence) | entail / contradict / neutral | zero-shot, then fine-tune on D9 | macro-F1, per-class recall | online | evidence panel | ESSENTIAL |
| 10 | Greenwash risk aggregator | Risk level | D12 annotated | outputs of 5–9 + metric checks | Low/Mod/High/Insufficient | transparent weights; calibrated on D12 dev | weighted F1, κ vs annotators | online | risk badge | ESSENTIAL |
| 11 | VADER | Fin. sentiment baseline | D5, D6 | text | pos/neg/neu | none | macro-F1, acc | online | news card | ESSENTIAL |
| 12 | FinBERT (ProsusAI) | Fin. sentiment | D5, D6 (eval); India headlines sample (D13) | text | 3-class | zero-shot eval; optional fine-tune | macro-F1 | batch (news job) | news, M7 | ESSENTIAL |
| 13 | DistilBERT fine-tune | Fin. sentiment | D5 (+D6) | text | 3-class | 5-fold CV | macro-F1 | batch | comparison only | ADVANCED |
| 14 | Zero-shot → BERT fine-tune | News category | D13 annotated India news | headline + summary | ~10 categories | stratified, grouped by story cluster | macro-F1, confusion | batch | news filters | ADVANCED |
| 15 | LR / RF / XGB / LGBM | News impact (tabular) | D14 fused panel | price + news + macro aggregates | abnormal ret h∈{1,5,20}, direction, fwd vol | walk-forward; price-only vs +news | MAE, RMSE, DA, AUC, DM-test | batch | stock page "news impact" | ADVANCED |
| 16 | LSTM / CNN-LSTM | News impact (sequence) | D14 | 30–60 day sequences | same | walk-forward, early stopping | same | batch | same | RESEARCH-EXT |
| 17 | Naive, Mean, ARIMA, ETS | Price/return forecast baselines | D1 | returns | fwd log-ret | rolling refit | MAE, RMSE, DA | batch | forecast page | ESSENTIAL |
| 18 | Linear, RF, XGB, LightGBM | Return forecast | D1 + D2 indices | technical + market-relative features | fwd log-ret, direction | expanding walk-forward; Optuna on inner fold | MAE, RMSE, DA, DM vs naive, backtest Sharpe | batch | forecast page | ESSENTIAL |
| 19 | LSTM, GRU | Return forecast | D1 | 60-day windows of features | fwd log-ret | walk-forward; scaler fit per fold; 3 seeds | same + loss curves | batch (TorchScript) | forecast page | ESSENTIAL (LSTM) / ADVANCED (GRU) |
| 20 | CNN-LSTM | Return forecast | D1 | same | same | same | same | batch | forecast page | ADVANCED |
| 21 | Temporal Fusion Transformer | Multi-horizon | D1 + known future covariates | — | quantiles | walk-forward | quantile loss | batch | — | RESEARCH-EXT |
| 22 | Historical vol, EWMA | Volatility baselines | D1 | returns | 20-d fwd realized vol | rolling | QLIKE, MSE | batch | risk widgets | ESSENTIAL |
| 23 | GARCH(1,1) / GJR | Volatility | D1 | returns | conditional var | rolling refit | QLIKE, MSE, MZ-regression | batch | risk widgets | ESSENTIAL |
| 24 | XGBoost vol | Volatility | D1 | RV lags (HAR), ATR, volume | fwd RV | walk-forward | QLIKE | batch | risk widgets | ADVANCED |
| 25 | K-Means, GMM, Gaussian HMM | Market regime | D2 NIFTY + VIX | 20-d ret, 20-d vol, breadth | latent state | fit on train period | silhouette/BIC, state persistence, episode alignment | batch | dashboard badge | ADVANCED |
| 26 | K-Means / Hierarchical (corr distance) | Asset clustering | D1 | return correlations | clusters | — | silhouette, stability | batch | diversification view | ADVANCED |
| 27 | Isolation Forest | Anomaly (price/news/ESG) | D1, D13, D3 | z-scored spikes | anomaly score | unsupervised; contamination tuned on known events | precision@k on labelled episodes | batch | alerts | ADVANCED |
| 28 | Rule-based risk scoring | Investor profile | questionnaire | answers | category | deterministic | consistency tests | online | onboarding | ESSENTIAL |
| 29 | Hybrid ranker | Recommendation | all scores | component scores | rank | weights; tuned by offline backtest of top-N | backtest Sharpe/ESG of top-N, NDCG on feedback | online | recommendations | ESSENTIAL |
| 30 | Preference learner | Personalization | D15 user feedback | component scores | accept prob | online logistic / bounded update | AUC on held-out feedback | online | recommendations | RESEARCH-EXT |
| 31 | MVO, GMV, MaxSharpe, RP, constrained | Optimization | D1 + ESG | μ, Σ, ESG vector | weights | solve (no training) | OOS Sharpe, Sortino, MDD, turnover | online | optimizer | ESSENTIAL |
| 32 | Monte Carlo (param + bootstrap) | Retirement | user inputs + D2 NIFTY history | μ, σ assumptions | corpus distribution | simulation | convergence check, analytic cross-check | online | retirement | ESSENTIAL |
| 33 | Event study | Macro reaction | D2 sector indices + D10 events | — | CAR | market model on estimation window | t-stat, CI | batch | macro page | ADVANCED |

## 2. Why these models, not others

- **Gradient boosting (XGBoost/LightGBM/CatBoost) for tabular tasks:** state of the art on mid-size tabular data, handles missing values natively, and fast to train on CPU, which suits a student laptop. CatBoost is included for its native handling of categorical sector features.
- **LSTM/GRU:** these are the canonical sequence baselines for financial forecasting in the literature. GRU has fewer parameters, which matters with limited data. They are included to *test* the claim that deep sequence models help, not to assume it.
- **CNN-LSTM:** convolution extracts local patterns before the recurrent layer, a common architecture in the price-forecasting literature, so it is a sensible ablation.
- **TFT:** strong for multi-horizon forecasting with known covariates, but heavy and data-hungry. It is a research extension only.
- **GARCH:** the econometric standard for volatility clustering. Any ML volatility model must beat it to be interesting.
- **HMM for regimes:** it models persistence (transition matrix) explicitly, which K-Means does not. GMM sits between them, so the three form a principled comparison.
- **FinBERT vs VADER:** VADER is a lexicon built for social media and ignores financial semantics ("liability" is not negative in finance). FinBERT is pre-trained on financial text. The comparison quantifies that gap.
- **NLI for claim verification:** greenwashing is "claim vs evidence" reasoning. NLI models are trained for exactly that entailment/contradiction structure. A sentiment model is not.
- **Ledoit-Wolf covariance:** the sample covariance of 150 assets on a few years of data is noisy and badly conditioned, and shrinkage is the standard fix.
- **Not chosen:** reinforcement-learning trading agents. They are hard to validate, easy to overfit, and would undermine the "no trading" stance. Also not chosen: graph neural networks over supply chains, because no reliable Indian supply-chain graph data exists (listed as future work).

## 3. Shared evaluation rules (enforced in code)

- Time-series: `TimeSeriesSplit` with expanding windows plus a **gap equal to the forecast horizon** (purging) so overlapping labels do not leak. Final test = last 15% of dates, untouched until model selection is frozen.
- Scalers, imputers and encoders are fitted inside each training fold only (sklearn `Pipeline`).
- NLP: `GroupShuffleSplit` by document/company to avoid near-duplicate leakage; 3 seeds; mean ± std reported.
- Every advanced model is reported against its baseline in the same table, with a significance test (Diebold–Mariano for forecasts, McNemar or paired bootstrap for classifiers).
- Leakage unit tests: assert that the max feature timestamp is earlier than the label start timestamp for every row.
