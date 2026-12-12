# 12 — Roadmap, Feasibility, Risks & Build Sequence

> **Scope update (2026-12-13):** the project now has exactly 10 modules: market dashboard, stock intelligence, ESG scoring, ESG prediction, greenwashing, news sentiment, news impact, recommendations, portfolio optimizer and RAG assistant. Anything else described below is **out of scope and will not be built**: macro events, controversies tracker, forecasting as its own module, predictive rebalancing, what-if simulator, retirement planner, and a separate trade-off optimizer. See [13-ten-module-alignment.md](13-ten-module-alignment.md).


## 1. Phases, milestones, dependencies

| Phase | Deliverable | Depends on | Key milestones |
|---|---|---|---|
| 0 Research & architecture | This blueprint | paper, spec | Paper comparison, model inventory, dataset plan, DB/API design |
| 1 Foundation | Working full stack: auth, layouts, health, Docker, CI | 0 | Register/login/logout/me end-to-end; backend↔ML health; tests in CI |
| 2 Market intelligence | Dashboard, movers, explorer, stock detail, charts, caching, jobs | 1 | Universe config (~120 NSE stocks); ingestion job; Redis; Socket.IO; technical indicators in Python |
| 3 ESG intelligence | BRSR collection + scoring + rankings + reliability | 2 (companies, fundamentals) | BRSR parser; scoring config v1; ESG pages; reliability |
| 4 NLP & greenwashing | News pipeline, sentiment comparison, claim pipeline, annotation tool | 3 (documents) | D12/D13 annotation started early in the phase; baseline vs NLI |
| 5 ML/DL predictions | Forecasting, volatility, regimes, ESG prediction, news impact; MLflow | 2, 4 | Walk-forward framework; baselines → GBM → LSTM/GRU; batch inference |
| 6 Personalization | Onboarding, risk profile, recommendations | 2, 3, 5 | Risk questionnaire; hybrid ranker; comparison page |
| 7 Portfolio management | Maker, analyzer, verdict, optimizer, rebalancing, scenarios | 6 | Optimizer + backtester; XIRR; verdict rules |
| 8 Advanced intelligence | Macro analyzer, retirement + MC, RAG assistant, preference learning | 3–7 | Qdrant; tools; guards |
| 9 MLOps & testing | DVC, drift, promotion gates, integration/security tests, backtests | all | Experiment reports C1–C10 |
| 10 Deployment & docs | Live demo, report, SRS, manuals, viva kit | all | Final report from actual results |

Note: the investor *onboarding UI* can be pulled forward into Phase 2–3 as a small task, because it needs no ML. The ranking logic stays in Phase 6.

## 2. Feasibility & risks

| Category | Items |
|---|---|
| **Realistic and free** | yfinance daily data for ~150 NSE stocks; indicators; GBM/LSTM training on CPU (daily data is small); GARCH/HMM; optimization; Monte Carlo; FinBERT/DistilBERT *inference* on CPU; zero-shot NLI on short texts; Qdrant/Mongo/Redis in Docker |
| **Needs paid/licensed data for a production-grade product** | True live NSE/BSE ticks (NSE data vendors), full-exchange breadth, licensed ESG ratings (MSCI/Sustainalytics/Refinitiv) for external validation, licensed full-text news. The prototype avoids all of these and labels its data honestly. |
| **Needs manual annotation** | D12 greenwashing claims (500–1,000); D13 Indian news sentiment/category (1.5–3k); C2 reliability audit; LLM evaluation question set |
| **Manual collection** | BRSR documents for ~150 companies × 3–4 years. XBRL parsing helps, but expect manual checking of a sample. This is the single biggest effort item, so it starts early. |
| **Runs locally** | Everything except LLM calls (or use Ollama locally). Fine-tuning DistilBERT on ~5k sentences runs on CPU in roughly tens of minutes to a few hours (VERIFY on hardware); a free Colab GPU is the fallback. |
| **External APIs** | yfinance (no key), Finnhub (free key), GDELT (no key), FRED (free key), LLM provider (paid key, or Ollama) |
| **Computationally expensive** | TFT; walk-forward of DL models × 150 stocks × 3 horizons. Mitigation: train *global* models across stocks (stock as a feature) instead of 150 separate models; GPU only for the final runs. |
| **Should be postponed** | TFT, ESG LSTM (insufficient history), graph models, preference-learning ML (needs real feedback), non-English reports, intraday modelling |
| **Key risks** | (1) yfinance breakage → provider abstraction plus stored history. (2) BRSR extraction effort → start in Phase 3 with a 30-company pilot. (3) Models not beating baselines → acceptable and reported. (4) Free-tier hosting RAM is too small for torch → batch predictions, ONNX, or a slimmer inference image. (5) Scope creep → strict tiering (ESSENTIAL first). |

## 3. Recommended implementation sequence (and why)

1. **Foundation (Phase 1).** Nothing can be integrated without auth, routing, the backend↔ML contract and CI.
2. **Market data + universe + indicators (Phase 2).** Every later module needs prices and the company universe. It also delivers a visible demo early.
3. **BRSR pilot + ESG scoring (Phase 3).** This is the research core inherited from the paper and the slowest data to collect, so it must start early.
4. **News + sentiment + greenwashing baseline (Phase 4).** Starting annotation early unblocks evaluation later.
5. **Forecasting/volatility framework with baselines (Phase 5).** A walk-forward harness is reused by M4, M7 and M17.
6. **Profiling + recommendations (Phase 6),** which need scores from 2, 3 and 5.
7. **Portfolio engine (Phase 7),** which needs recommendations, covariance and ESG.
8. **RAG assistant, retirement and macro (Phase 8).** The assistant needs tools that already exist.
9. **MLOps hardening and experiments (Phase 9),** then **deployment and report (Phase 10).**

## 4. Implementation checklist (master)

Legend: [x] done and verified · [ ] not started · [~] in progress

### Phase 0
- [x] Paper analysed; comparison A–G
- [x] Architecture, modules, model inventory, dataset plan, DB, API, frontend, LLM, maths, research design, roadmap

### Phase 1 — Foundation  (completed 2026-12-12)
- [x] Monorepo, .gitignore, .gitattributes, .env.example, README
- [x] Backend: Express 5 app, Zod env validation, Mongo connection, error handling, security middleware
- [x] Auth: register/login/logout/me, bcrypt, JWT httpOnly cookie, tokenVersion revocation, RBAC middleware
- [x] Backend → ML-service client + aggregated health endpoint (graceful degradation)
- [x] ML service: FastAPI app, settings, internal-key auth, health + model-registry status, PredictionEnvelope contract
- [x] Frontend: Vite + Tailwind v4, router, protected/guest routes, Redux auth slice, layouts, landing/login/register/dashboard/settings/system pages, honest "planned" states
- [x] Tests: backend 16 (Jest + Supertest), ML 4 (pytest), frontend 7 (Vitest + RTL); manual end-to-end smoke test
- [x] Docker Compose (validated with `docker compose config`; `up` not yet run), GitHub Actions CI

### Phase 2 — Market intelligence  (completed 2026-12-12)
- [x] Universe config: 146 NSE stocks / 20 sectors + 16 indices (`ml-service/config/universe.json`)
- [x] Yahoo adapter + ingestion pipeline (history full/incremental, quotes, EOD, profiles, bootstrap) with run log
- [x] MongoDB time-series price store; 381,136 bars loaded and audited ([datasheet](../datasets/D1-D2-market-data.md))
- [x] Indicator engine (SMA/EMA/RSI/MACD/Bollinger/ATR/crosses/S-R) + analytics (breadth, movers, sectors, returns/CAGR, vol, drawdown, price-break flags)
- [x] Backend market/stock/admin APIs, Redis cache (memory fallback), BullMQ IST schedules, Socket.IO update signal
- [x] Frontend: dashboard, market overview, gainers/losers, stock explorer, stock details with candlestick + indicator charts, provenance footers
- [x] Tests: ML 34, backend 34, frontend 13; live E2E on Atlas + Redis + headless browser
- [x] Learning layer: page intros, card explanations with live "Right now" sentences, term definitions, beginner-mode switch (content in `frontend/src/content/`)
- [ ] Not yet observed: a cron-time scheduled run; full `docker compose up`
- [ ] Backlog: demerger adjustment from NSE corporate-action ratios (flagged in UI for now)

### Phase 3 — ESG intelligence  (done 2026-12-12)
- [x] Our own ratios from annual statements (146 companies, 585 company-years) + sector-relative Financial health score ([datasheet](../datasets/D3-financial-statements.md))
- [x] ESG methodology config `esg-v1.1` (14 indicators, versioned), scoring engine (percentiles, completeness, shrinkage, confidence, rank)
- [x] Data reliability engine M20 (7 checks, bands, plain-language issues), stored separately from ESG
- [x] File-based BRSR ingestion: CSV transcription template, XBRL inspector, verified-only mapping (no guessed element names)
- [x] Backend `/api/esg/*`, `/api/stocks/:symbol/financials`, weekly `fundamentals` and `esg_score` jobs
- [x] Frontend: ESG Rankings, Data Reliability, Financial health and ESG cards on the stock page, with beginner explanations
- [x] BRSR XBRL reader (dimensions, units, prior year, assurance) and a mapping written from 115 real filings; batch folder ingestion
- [x] 115 real BRSR filings (FY2025-26, supplied by the client) loaded, scored and audited: unit, scale and headcount checks; flagged items left out of scores ([datasheet](../datasets/D4-brsr-esg.md))
- [x] Tests: ML 67, backend 43, frontend 30; browser screenshots with real ESG data
- [ ] Later: FY25 BRSR filings for score history; PDF spot-checks of the 8 companies with excluded items

### Phase 4 – 10
- [ ] See the milestones in §1; each phase report updates this checklist
- Standing rule for every phase: each new page/card/term ships with its plain-language explanation (PAGE_INTROS / EXPLAINERS / GLOSSARY)
