# 07 — Backend Architecture (Node.js / Express)

## 1. Layering

```
routes/        URL → middleware chain → controller        (no logic)
middleware/    requireAuth, authorize(role), validate(zodSchema), rateLimiter, errorHandler, notFound
controllers/   HTTP adapters: parse req → call service → shape response   (no DB calls)
services/      business logic & orchestration (DB, cache, ml-client, llm-client)
models/        Mongoose schemas
integrations/  mlService.client, llm.client, market providers, news providers (all external I/O)
jobs/          BullMQ queues, repeatable schedules, workers
validators/    Zod schemas per route (shared shapes in validators/common)
sockets/       Socket.IO server, auth handshake, rooms
utils/         ApiError, asyncHandler, logger, cache helpers, time (IST/UTC)
config/        env (Zod-validated), db, redis
```

Response envelope: `{ success: true, data, meta: { asOf, source, freshness, modelVersion? } }`. Errors use `{ success: false, error: { code, message, details? } }` with the HTTP status.

## 2. API catalogue

| Group | Endpoint | Auth | Controller → Service | Notes |
|---|---|---|---|---|
| Auth | `POST /api/auth/register` | public, rate-limited | auth → auth.service | sets httpOnly cookie |
| | `POST /api/auth/login` | public, rate-limited (10/15 min/IP) | | bcrypt compare, constant-ish timing |
| | `POST /api/auth/logout` | user | | clears cookie |
| | `GET /api/auth/me` | user | | |
| Investor | `GET/POST /api/investor/profile`, `PATCH /api/investor/preferences`, `GET /api/investor/risk-profile` | user | investor → profiling.service | risk scoring is deterministic in Node (fully testable) |
| Market | `GET /api/market/overview, /gainers, /losers, /indices, /sectors, /active-stocks` | user | market → market.service | Redis TTL 60–300 s, `meta.freshness` |
| Stocks | `GET /api/stocks`, `/:symbol`, `/:symbol/history?range=1y&interval=1d`, `/:symbol/fundamentals`, `/:symbol/technicals` | user | stock → stock.service (+ml for technicals) | |
| ESG | `GET /api/esg/rankings`, `/company/:symbol`, `/company/:symbol/history`, `/company/:symbol/reliability`, `GET /api/esg/controversies`; `POST /api/esg/predict`, `POST /api/esg/greenwashing/analyze` | user | esg → esg.service → ml | analyze is async: returns `jobId` and pushes the result over the socket |
| News | `GET /api/news`, `/news/esg`, `/news/company/:symbol`, `/news/sentiment/:symbol`; `POST /api/news/impact/analyze` | user | news → news.service | |
| Recommendations | `POST /api/recommendations/generate`, `GET /api/recommendations`, `GET /:id`, `POST /feedback` | user | reco → recommendation.service → ml rank | |
| Portfolios | CRUD `/api/portfolios`, `/:id/assets` | owner | portfolio → portfolio.service | owner check in service |
| Portfolio analysis | `POST /api/portfolio/analyze, /optimize, /rebalance, /scenario`; `GET /api/portfolio/:id/performance, /:id/verdict` | owner | analysis → analysis.service → ml | |
| Forecasting | `POST /api/predictions/forecast`, `GET /api/predictions/stock/:symbol`, `GET /api/predictions/models` | user | prediction → prediction.service | serves batch predictions; on-demand only for cheap models |
| Macro | `GET /api/macro/events`, `POST /api/macro/analyze` | user | macro → macro.service | |
| Retirement | `POST /api/retirement/calculate` (deterministic), `POST /api/retirement/simulate` (MC) | user | retirement → ml | |
| AI | `POST /api/ai/chat`, `/research`, `/explain` | user, stricter rate limit | ai → ai.service → ai-engine | streaming via SSE |
| System | `GET /api/health` | public | health | Mongo, ML service and Redis status |
| Admin | `/api/admin/jobs`, `/models`, `/annotations` | admin | | annotation tool, job triggers |

Detailed request/response schemas are written as each phase is implemented: Zod in code, and an OpenAPI 3.1 file at `docs/api/openapi.yaml`.

## 3. Communication with Python

`integrations/mlService.client.js` is the only code that calls the ML service.
- Base URL `ML_SERVICE_URL`, header `X-Internal-Key: ML_SERVICE_API_KEY`.
- Timeouts: 5 s by default and 60 s for optimization and Monte Carlo. Retries with backoff happen only on idempotent calls.
- A circuit breaker opens after N failures and returns `503 ML_UNAVAILABLE` quickly. Pages then still render cached and stored data.
- Request and response shapes are validated on both sides (Zod in Node, Pydantic in Python).

## 4. Background jobs (BullMQ)

| Queue | Schedule (IST) | Work |
|---|---|---|
| `market` | every 5 min during 09:15–15:30 Mon–Fri; EOD at 16:30 | quotes → `stocks`, snapshot, socket broadcast; EOD bars → `historicalprices` |
| `news` | every 30 min | fetch → dedupe → enqueue `nlp` |
| `nlp` | on demand | sentiment, category, entity link (calls ml) |
| `documents` | on demand / weekly | download BRSR, extract, greenwashing pipeline |
| `esg` | weekly / on new report | recompute scores and reliability |
| `inference` | nightly 18:00 | forecasts, volatility, regimes, impact |
| `portfolioMonitor` | nightly 19:00 | rebalancing triggers → notifications |
| `drift` | weekly | PSI/KS checks |

Workers are idempotent (upserts keyed by natural keys) and log to `datasourcemetadata`.

## 5. Caching policy (Redis)

| Key pattern | TTL | Invalidation |
|---|---|---|
| `market:overview` | 60 s (market hours) / 1 h (closed) | refresh job overwrites |
| `stock:{sym}:detail` | 5 min | quote update |
| `stock:{sym}:history:{range}` | 6 h (daily bars) | EOD job |
| `news:list:{filtersHash}` | 10 min | news job |
| `esg:company:{sym}` | 24 h | esg job |
| `pred:{task}:{sym}` | until next batch | inference job |
| `reco:{user}:{profileHash}:{modelVer}` | 6 h | profile change or new model version changes the key |

## 6. Security

bcrypt (cost 12) via `bcryptjs`. JWT HS256 in an httpOnly, `SameSite=Lax` cookie, `Secure` in production. `tokenVersion` supports server-side invalidation. Helmet headers. CORS allowlist. `express-rate-limit` (global plus stricter limits on auth and AI). Zod validation on every body and query. A NoSQL-injection guard rejects `$` and `.` in keys. Ownership checks in services. Request size limit of 1 MB for JSON. Uploads go through MIME and magic-byte checks, a 20 MB cap, and are stored outside the web root. All secrets come from env, and `.env` is gitignored. Admin actions are written to an audit log.
