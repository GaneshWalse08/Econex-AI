# 13. Alignment with the frozen 10-module scope (2026-12-13)

The project scope is now **exactly 10 modules**. This document maps the earlier blueprint (25 modules) onto them. Nothing that was built has been removed. Only *planned placeholders* that fall outside the 10 modules were taken out of the navigation.

## Module → phase → status

| # | Module | Phase | Status | Where |
|---|---|---|---|---|
| 1 | Market dashboard | 2 | ✅ Done. Market news overview waits for Module 6 | `/dashboard`, `/market`, `/market/movers`, `/watchlist` |
| 2 | Stock intelligence | 2 | ✅ Done | `/stocks`, `/stocks/:symbol` |
| 3 | ESG scoring | 3 | ✅ Done | `/esg`, `/esg/sectors`, `/esg/compare`, `/esg/methods`, `/esg/reliability` |
| 4 | ESG prediction (LR / RF / XGBoost) | 4 | ✅ Done. Only energy use is predictable; ESG scores are not, and the page says so | `/esg/prediction` |
| 5 | Greenwashing (LR / SVM / DistilBERT; BM25 vs Sentence Transformers) | 4 | ✅ Done | `/greenwashing` |
| 6 | News sentiment (VADER / LR / FinBERT) | 5 | ✅ Done. Live through GDELT, Finnhub and Marketaux (all free) | `/news` |
| 7 | News impact (price-only vs price + news) | 5 | ✅ Done. Tested on June to December 2026: news did not help predict next-day direction | `/news/impact` |
| 8 | Recommendations (rule / content / hybrid) | 6 | ✅ Done | `/onboarding`, `/recommendations` |
| 9 | Portfolio optimizer (equal / min variance / risk parity / ESG-tilted) | 7 | ✅ Done. Tested 2018–2026: calmer than an equal split, not clearly more profitable | `/portfolios/new`, `/portfolios/suggested`, `/portfolios` |
| 10 | RAG assistant | 8 | ✅ Done. Every number is checked against its source; works with or without a free AI key | `/assistant` |
| — | Basic MLOps (MLflow, DVC), model evaluation | 9 | ✅ Done. 8 models in use beat a simple method, 7 others are not used | `/models` |
| — | Deployment and documentation | 10 | Planned | — |

## Earlier blueprint modules → new home

| Earlier module | Decision |
|---|---|
| M20 data reliability | Part of Module 3 (kept) |
| M21 controversies | Dropped as a page. Controversy signals may feed Modules 5 and 6 if the user approves. The ESG score keeps its controversy deduction at 0 and says so. |
| M8 macro events, M19 retirement planner, M23 what-if simulator, M16 predictive rebalancing | Out of scope. Placeholders removed from the navigation. |
| M17/M18 forecasting | Out of scope as a separate module. Walk-forward evaluation is reused by Modules 4 and 7. |
| M15/M22 optimizer and trade-offs | Merged into Module 9 |
| M9 onboarding, M10/M11 recommendations | Module 8 |

No module outside the 10 will be added without the user's approval.
