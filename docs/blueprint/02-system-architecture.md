# 02 — Final Product Architecture

## 1. High-level architecture

```
                         ┌───────────────────────────────────────────────┐
                         │                React Frontend                 │
                         │ Vite · Tailwind · Redux Toolkit · Router      │
                         │ Recharts · Lightweight-Charts · Socket.IO     │
                         └───────────────┬───────────────▲───────────────┘
                              HTTPS REST │ (cookie JWT)  │ WebSocket (market ticks,
                                         ▼               │ job completion, alerts)
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        Node.js / Express API Gateway (backend)                  │
│ auth · RBAC · validation · rate-limit · users · profiles · portfolios · reco     │
│ orchestration · LLM orchestration · caching · Socket.IO server                  │
│   ┌──────────────┐  ┌──────────────┐  ┌───────────────────┐  ┌───────────────┐   │
│   │ Controllers  │→ │  Services    │→ │ Integrations      │  │ BullMQ jobs   │   │
│   └──────────────┘  └──────┬───────┘  │ ml-client, llm,   │  │ (schedulers + │   │
│                            │          │ yfinance-proxy,   │  │  workers)     │   │
│                            │          │ news providers    │  └──────┬────────┘   │
└────────────┬───────────────┼──────────┴─────────┬─────────┴─────────┼────────────┘
             │               │                    │                   │
     Mongoose│        ioredis│     HTTP + X-Internal-Key              │ Redis queues
             ▼               ▼                    ▼                   ▼
     ┌──────────────┐ ┌────────────┐  ┌──────────────────────────────────────────┐
     │  MongoDB     │ │   Redis    │  │     Python FastAPI ML Service            │
     │ operational  │ │ cache +    │  │ ingestion · features · ESG · NLP ·       │
     │ + time-series│ │ BullMQ     │  │ forecasting · volatility · regimes ·     │
     │ collections  │ └────────────┘  │ portfolio/quant engine · Monte Carlo ·   │
     └──────▲───────┘                 │ explainability · batch inference         │
            │  pymongo (batch writes) └────┬───────────────┬─────────────────────┘
            └──────────────────────────────┘               │
                                             ┌─────────────▼─────────┐ ┌───────────┐
                                             │ Model artifacts (disk │ │  MLflow   │
                                             │ / object storage)     │ │ tracking +│
                                             │ DVC-versioned data    │ │ registry  │
                                             └───────────────────────┘ └───────────┘
   ┌───────────────────────────────┐      ┌────────────────────────────────────────┐
   │ AI engine (Python, Phase 8)   │◄────►│ Vector DB (Qdrant) — BRSR / annual      │
   │ RAG · embeddings · tools ·    │      │ report / news / RBI chunks + metadata   │
   │ prompt templates · guards     │      └────────────────────────────────────────┘
   └──────────────┬────────────────┘
                  ▼
        LLM provider abstraction (OpenAI | Gemini | Anthropic | local)
```

## 2. Services and responsibilities

| Service | Tech | Owns | Talks to |
|---|---|---|---|
| **frontend** | React 19 + Vite, JS | UI, client state, charts, forms | backend only (REST + Socket.IO). It never calls the ML service or the LLM directly. |
| **backend** | Node 24, Express 5, Mongoose | Identity, authorization, user data (profiles, portfolios, watchlists, feedback), API contracts, caching, job scheduling, orchestration | MongoDB, Redis, ML service, AI engine, external market/news APIs |
| **ml-service** | FastAPI, Pydantic v2 | All numerical intelligence: features, scores, models, optimization, simulations, batch inference | MongoDB (read features / write batch predictions), artifacts, MLflow |
| **ai-engine** | Python (FastAPI), Phase 8 | RAG retrieval, LLM calls, tool-calling loop, citation building | Qdrant, LLM provider, **backend tool endpoints** (so tools inherit auth), ml-service |
| **MongoDB** | Atlas / local container | Operational data plus time-series prices (native time-series collections) | — |
| **Redis** | Redis 7 | Response caches (TTL), BullMQ queues, rate-limit counters | — |
| **Qdrant** | Qdrant | Vector embeddings with payload metadata (company, year, doc type, page) | — |
| **MLflow** | MLflow server | Experiment runs, metrics, artifacts, model registry stages | — |
| **DVC** | CLI + remote | Versioning of raw/processed datasets and pipelines | — |

### Why this split

- **Why Node for the API and Python for ML?** The MERN stack is required. Python is where the serious numerical ecosystem lives (scikit-learn, PyTorch, statsmodels, cvxpy/PyPortfolioOpt, transformers), and re-implementing GARCH or a convex optimizer in JavaScript would be slower to write and less correct. The boundary is a typed HTTP contract (Pydantic ↔ Zod), so each side can be tested alone.
- **Why the frontend never calls Python directly:** one auth boundary, one rate-limit point and one place to cache. Personal data stays behind the backend's authorization rules.
- **Why batch inference:** forecasting 150 stocks × 3 horizons × several models on every page view would be slow and would need GPU-class hosting. Nightly jobs write `ModelPredictions` documents tagged with model version and as-of timestamp. Pages read from them. Only cheap, user-specific computation (optimization, Monte Carlo, portfolio metrics) runs per request.
- **Why a separate ai-engine:** LLM orchestration (prompting, retrieval, guards) changes at a different pace from both the business API and the ML models. Keeping it separate stops prompt logic from leaking into controllers.

## 3. Communication contracts

| From → To | Protocol | Auth | Notes |
|---|---|---|---|
| Browser → backend | HTTPS REST JSON, `/api/*` | httpOnly `econex_token` cookie (JWT, HS256) | CORS restricted to the frontend origin, credentials enabled |
| Browser ↔ backend | Socket.IO | Same cookie, verified in the handshake | Rooms per user plus a public `market` room |
| backend → ml-service | HTTP JSON, `/ml/*` | `X-Internal-Key` shared secret (env) | Not exposed publicly in deployment. Timeouts and retries are set in `integrations/mlService.client.js`. |
| ai-engine → backend tools | HTTP JSON | Short-lived service JWT carrying the user id | Tools run with the *user's* permissions, so the assistant cannot read another user's portfolio |
| ml-service → MongoDB | pymongo | DB credentials | Read-mostly. Writes only to prediction/score collections. |
| Jobs | BullMQ over Redis | — | Repeatable jobs (cron) and on-demand jobs (document processing) |

Every ML response carries this envelope:

```json
{
  "model": {"name": "stock_forecast_lgbm", "version": "2027.01.15-a1b2c3", "trained_at": "..."},
  "as_of": "2027-01-16T10:00:00+05:30",
  "input_meta": {"symbol": "INFY.NS", "horizon": 5, "feature_window_end": "..."},
  "prediction": {},
  "uncertainty": {"interval": [-0.031, 0.024], "level": 0.8, "method": "conformal"},
  "evaluation_ref": "mlflow-run-id",
  "warnings": []
}
```

## 4. Main request flows

### 4.1 Read flow (e.g. stock detail page)
Frontend `GET /api/stocks/INFY.NS` → backend checks Redis key `stock:INFY.NS:detail` → on a miss it reads Mongo (`Companies`, `FinancialFundamentals`, latest `ESGScores`, latest `ModelPredictions`) → it assembles the DTO with provenance fields (`source`, `as_of`, `freshness`) → caches it with a TTL → returns.

### 4.2 Compute flow (e.g. optimize portfolio)
Frontend `POST /api/portfolio/optimize` → backend validates the body (Zod), loads the user profile and constraints, and loads the price history window for the assets → `POST /ml/portfolio/optimize` → Python estimates μ and Σ (Ledoit-Wolf) and solves the convex program → returns weights and metrics → backend stores a `PortfolioOptimizations` document → returns it. The LLM explanation is a separate, optional call, so an LLM outage never breaks the numbers.

### 4.3 Batch flow (nightly, after market close in IST)
1. `market.refreshEOD` downloads OHLCV for the universe and indices, then upserts into `HistoricalPrices`.
2. `news.fetch` → `news.classify`: dedupe, entity linking, sentiment and category, stored in `NewsArticles`/`NewsSentiment`.
3. `ml.batchInference`: forecasts, volatility, regimes and news-impact are written to `ModelPredictions` with the model version.
4. `portfolio.monitor`: for each saved portfolio, the trigger rules run. If any fires, the rebalance proposal and a `Notifications` document are created.
5. `ml.driftCheck`: PSI and KS tests on features and rolling errors. Alerts go to the admin dashboard.

### 4.4 AI assistant flow
Query → intent detection → retrieval (Qdrant, filtered by company/year) → tool selection (`get_esg_score`, `analyze_portfolio`, …) → tool results (the only source of numbers) → LLM composes the answer with citations to chunk ids and tool outputs → guard checks that every number in the answer appears in the tool outputs → response.

## 5. Deployment topology (target)

| Component | Dev | Demo deployment |
|---|---|---|
| frontend | Vite dev server :5173 | Vercel (static) |
| backend | :5000 | Render/Railway web service |
| ml-service | :8000 | Render/Railway (CPU, ≥1–2 GB RAM). Deep models are exported to TorchScript/ONNX or served from batch predictions only. |
| MongoDB | Docker `mongo:7` | Atlas (M0 free = 512 MB, VERIFY. Enough for ~150 stocks of daily history plus metadata. Raw PDFs are not stored in Mongo.) |
| Redis | Docker `redis:7` | Upstash/Render Redis |
| Qdrant | Docker | Qdrant Cloud free tier or co-hosted |
| MLflow | local `mlruns/` + UI | Local only (artifacts committed by reference via DVC) |
