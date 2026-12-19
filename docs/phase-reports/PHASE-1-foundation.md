# Phase 1 Report — Foundation

*Written as I would explain the build to an interviewer or client: what exists now, how each part connects, why each tool was chosen, and how I verified it.*

---

## 1. "What did you build in this phase?"

A working, tested, full-stack skeleton that every later module plugs into:

| Layer | What works now |
|---|---|
| **Frontend** (React) | Landing page; register and login with validated forms; session restore on refresh; protected routes; app shell with a sidebar listing all 25 modules; live dashboard status card; settings; a system-status page with the model registry |
| **Backend** (Express) | `register / login / logout / me`, bcrypt password hashing, JWT in an httpOnly cookie, role-based authorization, Zod validation, rate limiting, security headers, NoSQL-injection guard, uniform error envelope, aggregated health check |
| **ML service** (FastAPI) | Health endpoint; internal-key authentication; model-registry endpoint; the shared `PredictionEnvelope` response contract that every future model will return |
| **Infrastructure** | Docker Compose (Mongo + ML + backend + nginx frontend), GitHub Actions CI running all three test suites, `.env.example`, git attributes and ignores |

There is deliberately **no market or ESG data yet**. Pages for later phases show a "Planned · Phase N" card rather than fake numbers, as the project rules require.

## 2. "Walk me through what happens when a user signs up."

```
Browser (RegisterPage)
  │ 1. React Hook Form + Zod validate the input on the client (fast feedback)
  │ 2. Redux thunk `register` → authService.register → axios POST /api/auth/register
  ▼                                      (withCredentials: true so cookies flow)
Vite dev proxy (dev) / nginx (Docker) ── same origin, so the cookie is first-party
  ▼
Express app.js middleware chain:
  helmet → cors(allowlist) → express.json(1 MB limit) → cookieParser → globalLimiter → rejectMongoOperators
  ▼
routes/auth.routes.js:  authLimiter → validate(registerSchema) → auth.controller.register
  ▼
services/auth.service.js:
  - checks the email is not taken (409 otherwise)
  - bcrypt.hash(password, 12 rounds)
  - User.create(...)  → MongoDB `users` collection (unique index on email)
  ▼
controller signs a JWT {sub: userId, role, tv: tokenVersion} and sets it as an
httpOnly, SameSite=Lax cookie (Secure in production) → responds 201 { success, data: { user } }
  ▼
Redux stores the user → status 'authenticated' → router navigates to /dashboard
```

**On page refresh,** `App.jsx` calls `GET /api/auth/me`. The browser sends the cookie automatically, and `requireAuth` verifies the JWT signature and expiry. It then loads the user and checks `isActive` and `tokenVersion`. While this check runs, `ProtectedRoute` shows "Checking your session…", so the login page never flashes for a user who is already signed in.

## 3. "Why these specific choices?"

| Decision | Reason | Alternative considered |
|---|---|---|
| **JWT in an httpOnly cookie** | JavaScript cannot read it, so an XSS bug cannot steal the token. The browser sends it automatically. | `localStorage` + Authorization header: readable by any injected script |
| **`SameSite=Lax`** | Blocks cross-site POSTs (CSRF) while keeping normal navigation working | Separate CSRF tokens (added later if cross-site deployment is needed) |
| **Same-origin proxy (Vite in dev, nginx in Docker)** | The cookie stays first-party, and production needs no CORS | Cross-origin calls need `SameSite=None; Secure` and are more fragile |
| **`tokenVersion` in the JWT** | Lets the server revoke every session for a user (password change, "log out everywhere") with no token blacklist | A Redis blacklist adds complexity |
| **bcrypt, cost 12** (`bcryptjs`) | Slow, salted hash designed for passwords. `bcryptjs` is the same algorithm in pure JS, so Windows contributors need no native build tools. | SHA-256: far too fast to resist brute force |
| **Dummy-hash compare for unknown emails** | Login takes similar time for "no such user" and "wrong password", which reduces account enumeration. Both return the same message. | — |
| **Zod on both client and server** | The client gives fast feedback. The server is the real security boundary, because the client can be bypassed. The schemas mirror each other. | express-validator: Zod also serves the frontend |
| **Config validated at startup** (`config/env.js`) | The server refuses to start with a weak `JWT_SECRET` (under 32 chars) or a missing ML key, instead of failing mysteriously later | Reading `process.env` ad hoc |
| **`createApp()` separate from `server.js`** | Tests import the app without opening a port or a real DB connection | — |
| **Express 5** | Async errors reach the error handler automatically (no try/catch boilerplate) | Express 4 + `express-async-handler` |
| **FastAPI + Pydantic** | Typed request/response models and automatic `/docs`. The Python ML ecosystem lives here. | Flask: no built-in validation |
| **Internal key with `hmac.compare_digest`** | Only the backend can call `/ml/*`. Constant-time comparison avoids timing leaks. | Exposing the ML service publicly |
| **Minimal Python requirements** | Only FastAPI/Uvicorn/Pydantic for now. scikit-learn, torch etc. are added in the phase whose code uses them. | Installing everything up front: slow builds, unexplained dependencies |
| **Tailwind v4 + in-house UI kit** | Full control of the fintech look (charcoal/emerald), with a tiny bundle and no TypeScript requirement | shadcn/ui (assumes TypeScript + Radix setup) |
| **One navigation config** (`routes/navigation.js`) | The sidebar and the router are generated from one list, which records each module's phase and ID, so they can never drift apart | Hand-maintained routes and menu |

## 4. "How do the services communicate?"

| From → To | How | Secured by |
|---|---|---|
| Browser → backend | REST `/api/*` (JSON) | httpOnly JWT cookie, CORS allowlist, rate limits |
| Backend → ML service | `integrations/mlService.client.js` (the *only* file allowed to call Python) | `X-Internal-Key` header; 5 s timeout; failures become `503 ML_UNAVAILABLE` |
| Backend → MongoDB | Mongoose | connection string in env |

**Graceful degradation is designed in.** If the ML service is down, `/api/health` reports `degraded` and the ML service as `down`, and the API keeps serving. A test proves this.

## 5. "Show me the code map."

```
backend/src/
  config/env.js            validated environment (Zod)
  config/db.js             Mongo connect/disconnect/status
  models/User.js           users schema (email unique, passwordHash select:false, role, tokenVersion, consent)
  validators/auth.validators.js   password policy, email normalisation
  middleware/              auth (requireAuth, authorize), validate, rateLimiter, sanitize, errorHandler
  services/auth.service.js        register/login business logic, JWT signing
  services/health.service.js      aggregates API + Mongo + ML status
  integrations/mlService.client.js the backend→Python boundary
  controllers/, routes/           thin HTTP adapters
  app.js / server.js              app factory / process entry with graceful shutdown
ml-service/
  main.py                  app factory
  src/core/config.py       pydantic-settings (requires ML_SERVICE_API_KEY)
  src/core/security.py     internal-key dependency
  src/core/schemas.py      PredictionEnvelope, ModelInfo (contract for all future models)
  src/inference/registry.py reads artifacts/registry.json and never invents entries
  src/api/health.py, models.py
frontend/src/
  routes/                  navigation config, AppRouter, ProtectedRoute/GuestRoute
  layouts/                 AuthLayout, AppLayout (sidebar + topbar)
  redux/                   store, authSlice (idle → checking → authenticated/anonymous)
  services/                axios instance + error normalisation, auth & system services
  components/              ui kit, feedback states (loading/error/empty), DataFooter (source·as-of·freshness)
  pages/                   Landing, Auth, Dashboard, Planned, Settings, SystemStatus, NotFound
```

## 6. "How did you verify it?"

| Check | Result |
|---|---|
| Backend Jest + Supertest with an in-memory MongoDB | **16/16 passed**. Covers register, duplicate email, validation errors, operator injection, login, wrong password, unknown email, `/me`, tampered cookie, `tokenVersion` revocation, logout, health up/down, internal-key header, 404, malformed JSON, auth-required route. |
| ML service pytest | **4/4 passed**. Health is public; models endpoint rejects a missing or wrong key; empty registry is reported honestly; registry file is parsed. |
| Frontend Vitest + Testing Library | **7/7 passed**. Reducer states; anonymous redirect to login; client-side validation blocks the API call; successful login navigates to dashboard; password confirmation; planned modules show a phase label and no data. |
| Frontend production build | Succeeds. A chunk-size warning (~500 kB) will be addressed with route-level code-splitting once real pages exist (Phase 2). |
| **Manual end-to-end with real processes** (local MongoDB 8.2, uvicorn, node, vite) | health `ok` with all 3 services up; register → cookie `HttpOnly; SameSite=Lax`; `/me` returns the user; backend → ML model registry via the internal key; direct ML call without the key → **401**; logout → `/me` **401**; login through the Vite proxy → 200; SPA deep link `/dashboard` → 200. A throwaway `econex_smoke` database was used and then dropped. |
| `docker compose config` | Valid |
| `docker compose up --build` | **Not executed.** Docker Desktop was not running on the dev machine. Run it once Docker is started. |

## 7. "What are the known limitations right now?"

- No refresh-token rotation: sessions last 1 day, then the user logs in again. Phase 9 solved this differently: every request checks that the login still exists, so it can be ended at once.
- In the Docker setup the backend runs with `NODE_ENV=production`, which sets the `Secure` cookie flag. Browsers accept that on `http://localhost`, but any other plain-HTTP host would need HTTPS.
- Moderate `npm audit` advisories exist only in **dev** tooling (jest's transitive `minimatch`), not in runtime dependencies.
- Redis, Socket.IO and BullMQ are designed but intentionally not added until Phase 2, where market caching and scheduled refresh first need them.

## 8. "How do I run it?"

```bash
# 1. secrets
cp .env.example backend/.env        # set JWT_SECRET (≥32 chars) and ML_SERVICE_API_KEY (≥16)
echo ML_SERVICE_API_KEY=<same key> > ml-service/.env
# 2. ML service
cd ml-service && python -m venv .venv && .venv\Scripts\activate && pip install -r requirements-dev.txt
uvicorn main:app --reload --port 8000           # docs: http://localhost:8000/docs
# 3. backend (MongoDB on localhost:27017)
cd backend && npm install && npm run dev        # http://localhost:5000/api/health
# 4. frontend
cd frontend && npm install && npm run dev       # http://localhost:5173
# tests
cd backend && npm test ; cd ml-service && pytest ; cd frontend && npm test
```

**Expected output:** open http://localhost:5173, register, and you land on the dashboard. The "Platform status" card shows API, MongoDB and ML service as **up**, and *System Status* shows "No trained models yet".

## 9. What Phase 2 adds next

The market intelligence pipeline:
- a universe config of about 120 NSE companies with sectors
- a yfinance ingestion job in Python
- a Mongo time-series collection for prices
- Redis caching, BullMQ scheduled refresh and Socket.IO updates
- technical indicators computed in Python
- the real dashboard, gainers and losers, stock explorer, and stock details with candlestick and indicator charts

Every value will carry a source, timestamp and `DELAYED/EOD` label.
