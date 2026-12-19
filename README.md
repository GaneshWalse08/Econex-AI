# ECONEX AI

**Live: https://econex-ai-chi.vercel.app** (free account, no e-mail check)

**AI-Powered Sustainable Investment Intelligence and Personalized Portfolio Management Platform**
(University major project, extending *"Sustainable Investment Using ESG Index"*, VIT Pune.)

ECONEX AI has 10 modules: (1) market dashboard, (2) stock intelligence, (3) ESG scoring from SEBI BRSR disclosures, (4) ESG prediction, (5) greenwashing detection, (6) news sentiment, (7) news-to-stock impact, (8) recommendations, (9) portfolio optimizer and (10) an evidence-grounded RAG assistant. See [module alignment](docs/blueprint/13-ten-module-alignment.md).

> ⚠️ Academic research prototype. Not investment advice. Not SEBI-registered. Market data from Yahoo Finance is delayed and for research use only. The system never executes trades.

## Repository layout

| Path | Responsibility |
|---|---|
| `frontend/` | React + Vite + Tailwind + Redux Toolkit UI |
| `backend/` | Node.js/Express API gateway: auth, users, portfolios, orchestration, caching, jobs; the research assistant (`src/assistant/`) |
| `ml-service/` | Python FastAPI service: features, ESG scoring and prediction, NLP, news impact, optimization |
| `docs/blueprint/` | Phase 0 technical blueprint |
| `docs/phase-reports/` | Per-phase explanation reports |
| `vercel.json`, `.github/workflows/` | Free hosting and scheduled jobs ([how to deploy](docs/DEPLOYMENT.md)) |

## Status

| Phase | Status |
|---|---|
| 0 Research & architecture | ✅ Done ([blueprint](docs/blueprint/00-INDEX.md), [report](docs/phase-reports/PHASE-0-research-and-architecture.md)) |
| 1 Foundation | ✅ Done ([report](docs/phase-reports/PHASE-1-foundation.md)) |
| 2 Market intelligence | ✅ Done ([report](docs/phase-reports/PHASE-2-market-intelligence.md), [datasheet](docs/datasets/D1-D2-market-data.md)) |
| 3 ESG intelligence | ✅ Done: 115 companies scored from real BRSR filings, with separate data reliability ([report](docs/phase-reports/PHASE-3-esg-intelligence.md), datasheets [D3](docs/datasets/D3-financial-statements.md), [D4](docs/datasets/D4-brsr-esg.md)) |
| 1–3 gap closure (10-module spec) | ✅ Done: module-based navigation, watchlists, benchmark comparison, momentum, ESG weighting comparison (configured / equal / PCA), ESG trends, company comparison, sector view ([report](docs/phase-reports/PHASE-1-3-completion.md), [module alignment](docs/blueprint/13-ten-module-alignment.md), [data-source licensing](docs/datasets/data-source-evaluation.md)) |
| 4 ESG prediction + greenwashing (M4, M5) | ✅ Done: LR / RF / XGBoost vs two baselines (only energy is predictable; ESG scores are not, and the page says so), claim detection (TF-IDF LR / SVM vs DistilBERT), evidence search (BM25 vs Sentence-Transformers) over 114 BRSR reports ([report](docs/phase-reports/PHASE-4-esg-prediction-greenwashing.md)) |
| Automated external data | ✅ Done: one command downloads, validates, maps, versions (DVC), tracks (MLflow) and stores 7 open datasets; 2 blocked sources reported ([report](docs/datasets/D6-automated-dataset-pipeline.md), [data dictionary](docs/datasets/D6-data-dictionary.md)) |
| 5 News sentiment + impact (M6, M7) | ✅ Done: FinBERT reads live headlines (macro-F1 0.874) from GDELT, Finnhub and Marketaux. Tested on 198 days of past news: mood and price move together weakly on the same day, but news did not help predict next-day direction, and the page says so ([report](docs/phase-reports/PHASE-5-news-sentiment-impact.md), [datasheet](docs/datasets/D11-live-news.md)) |
| 6 Investor profile + recommendations (M8) | ✅ Done: risk level from visible points; rule-based vs content-based vs hybrid lists with reasons and warnings; no reliable evidence that they beat the market, and the page says so ([report](docs/phase-reports/PHASE-6-recommendations.md)) |
| 7 Portfolio optimizer (M9) | ✅ Done: four ways to split chosen shares (equal, lowest risk, balanced risk, ESG-tilted) into whole shares in rupees; suggested portfolios (for you / by business type / overall); saved portfolios followed against the NIFTY 50 and improved (before/after, whole shares to sell and buy, weak-share swaps, past outcome ranges, efficient frontier). In a 2018–2026 monthly test the risk-based mixes were calmer than an equal split but not clearly more profitable, and the page says so ([report](docs/phase-reports/PHASE-7-portfolio-optimizer.md)) |
| 8 Research assistant (M10) | ✅ Done: answers questions from ECONEX data with a source for every fact; free AI (Gemini, Groq) only words the answer and every number is checked; works without a key too. Right data chosen for 48 of 54 unseen questions. In a live test 18 of 20 answers were worded by the AI and passed the check ([report](docs/phase-reports/PHASE-8-research-assistant.md)) |
| 9 MLOps, model evaluation, testing | ✅ Done: every model is compared with a simple method (8 in use pass, 7 others are not used); daily check of models and data; model cards; logins that can be ended ([report](docs/phase-reports/PHASE-9-mlops-testing.md), [model cards](docs/models/)) |
| 10 Deployment and documentation | ✅ Done: live at https://econex-ai-chi.vercel.app on free hosting, with a separate database that holds no personal data from the laptop. The automatic news update is not switched on yet ([report](docs/phase-reports/PHASE-10-deployment.md), [how to deploy](docs/DEPLOYMENT.md)) |

## Quick start (local, without Docker)

Prerequisites: Node ≥ 20, Python 3.11/3.12, MongoDB running locally (or a MongoDB Atlas URI).

```bash
cp .env.example backend/.env           # then edit secrets
cp .env.example ml-service/.env

# ML service
cd ml-service
python -m venv .venv
.venv\Scripts\activate                  # Windows   (source .venv/bin/activate on macOS/Linux)
pip install -r requirements-dev.txt
python -m src.ingestion.market_pipeline bootstrap   # first time only: loads 10y prices + quotes + profiles (~11 min on Atlas M0)
python -m src.fundamentals.pipeline                 # our own ratios + financial health from annual statements (~1 min)
uvicorn main:app --reload --port 8000

# Optional: Redis for scheduled market refresh + shared cache
docker compose up -d redis              # then set REDIS_URL=redis://localhost:6379 in backend/.env

# Backend (new terminal)
cd backend && npm install && npm run dev   # http://localhost:5000/api/health

# Research assistant, once: report passages and search model. Free AI keys are optional (see .env.example)
cd ml-service && python -m src.ml.greenwashing.publish
cd backend && npm run assistant:model

# Frontend (new terminal)
cd frontend && npm install && npm run dev  # http://localhost:5173
```

## Quick start (Docker)

```bash
cp .env.example .env    # set JWT_SECRET and ML_SERVICE_API_KEY
docker compose up --build
# Mongo container is on host port 27018; set MONGODB_URI in .env to use Atlas instead.
# Load market data once: docker compose exec ml-service python -m src.ingestion.market_pipeline bootstrap
# frontend http://localhost:8080 · backend http://localhost:5000 · ml http://localhost:8000/docs
```

## Tests

```bash
cd backend && npm test
cd ml-service && pytest
cd frontend && npm test
```
