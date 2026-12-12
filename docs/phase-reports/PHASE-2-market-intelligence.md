# Phase 2 Report — Market Intelligence

*Written as I would explain the build to an interviewer or client: what exists now, how each part connects, why each tool was chosen, how the data flows, and how I verified it, including what went wrong.*

---

## 1. "What did you build in this phase?"

Real Indian market data, end to end. It comes from a provider, through a Python pipeline, into MongoDB, through the API, and onto charts. Every number on screen carries its source, time and freshness.

| Layer | What works now |
|---|---|
| **Data** | 146 NSE companies in 20 sectors + 16 indices. 10 years of daily prices (381,136 bars), latest quotes, company profiles and key statistics, all in MongoDB Atlas. |
| **ML service** (Python) | Ingestion pipeline (history / quotes / EOD / profiles / bootstrap). Technical-indicator engine (SMA, EMA, RSI, MACD, Bollinger, ATR, crossovers, support/resistance). Market analytics (breadth, movers, sector performance, period returns, volatility, drawdown, data-quality breaks). Internal API to run jobs and compute technicals. |
| **Backend** (Node) | `/api/market/*` and `/api/stocks/*` (read-only, cached, validated). Admin job triggers. Redis cache with in-memory fallback. BullMQ scheduled jobs on the IST market calendar. Socket.IO push of "market updated". |
| **Frontend** (React) | Real dashboard. Market overview. Gainers & losers. Stock explorer (search, sector filter, sort, pagination). Stock details: candlesticks + volume + SMA/Bollinger overlays, RSI, MACD, drawdown, period returns, risk metrics, plain-language indicator descriptions, key statistics, company profile. |
| **Infrastructure** | Redis service in Docker Compose. Mongo container moved to host port 27018 (no clash with a local MongoDB). Compose can point at Atlas through `.env`. ML Docker image now ships the universe config. |

## 2. "How does data get from the market to the screen?"

```
 Yahoo Finance (unofficial, delayed)
        │  yfinance — called ONLY from ml-service/src/ingestion/yahoo.py
        ▼
 ML service: market_pipeline.py ──► transforms.py (pure, unit-tested)
        │   patch missing closes · build quote docs · compute snapshot (breadth, movers, sectors)
        ▼  pymongo bulk writes (Python owns every market write + the indexes)
 MongoDB Atlas  econex
   historicalprices (time series) · stocks (quotes) · companies · financialfundamentals
   marketsnapshots (TTL 30 days) · datasourcemetadata (run log per source)
        ▲ read-only Mongoose models            ▲ pymongo (prices for indicator maths)
        │                                       │
 Backend (Express) ── X-Internal-Key ──► ML service POST /ml/stocks/technicals
   cache: Redis (or in-memory) ── BullMQ schedules ── POST /ml/ingest/market/{job}
   Socket.IO: emits market:updated after each job
        │  REST /api/market, /api/stocks   (JWT cookie, Zod-validated)
        ▼
 React: services → useLiveResource (refetches on market:updated) → tables / charts → DataFooter
```

**Scheduled refresh** (BullMQ, timezone Asia/Kolkata):

| Job | Schedule | What it does |
|---|---|---|
| `quotes-intraday` | every 5 min, 09:00–15:55, Mon–Fri | quotes + new snapshot (freshness DELAYED) |
| `eod-close` | 15:45 Mon–Fri | after-close quotes, patch today's bar, snapshot (EOD) |
| `eod-evening` | 18:30 Mon–Fri | same again, once the provider has published official closes |
| `history-monthly-rebuild` | 07:00 on the 1st | full 10-year reload of every symbol (safety net for corporate actions) |
| `profiles-weekly` | 08:00 Saturday | profiles + key statistics |

After each job the backend **invalidates** the `market:`, `stock:` and `stocks:` cache prefixes and emits `market:updated` on Socket.IO. Open pages **refetch over REST**. The socket carries a signal, never data, so there is one source of truth and one auth path.

## 3. "Walk me through one request: opening the RELIANCE page."

1. React route `/stocks/RELIANCE` lazy-loads `StockDetailsPage`.
2. It calls `GET /api/stocks/RELIANCE` and `GET /api/stocks/RELIANCE/technicals?range=1Y`.
3. Backend: `requireAuth` checks the JWT cookie. `validate(symbolParam)` allows only `[A-Za-z0-9&^._-]` and uppercases. `getOrSet('stock:RELIANCE:detail', 120s)` returns from Redis, or reads `companies` + `stocks` + the latest `financialfundamentals` in parallel.
4. For technicals, the backend calls the ML service with the internal key. Python loads the full stored history (so the 200-day average is correct at the start of the visible range), computes indicators with pandas, and slices to the 1-year window. It returns series, latest values, signal descriptions, cross events, support/resistance, period returns, risk metrics, a **data-quality** block and its methodology. The backend caches it for 30 minutes.
5. If the ML service is down, the page **falls back** to `GET /history` (stored bars only) and says indicators are unavailable. The page degrades instead of breaking.
6. Every card ends in a `DataFooter`: freshness badge (End of day / Delayed), source, quote time or "Daily bars through <date>", fetch time and scope.

## 4. "Why these choices?"

| Decision | Why | Alternatives rejected |
|---|---|---|
| **Python writes market data, Node reads it** | The maths (pandas) and the provider library (yfinance) are Python. A single writer means a single owner for schemas and indexes. | Node ingestion (no mature yfinance equivalent; the maths would be duplicated). |
| **MongoDB time-series collection** for prices | Columnar compression and bucketing for 380k+ rows. Efficient `{symbol, date range}` scans. Fits the existing Mongo stack. | A separate TimescaleDB (another database to run); a plain collection (larger, slower). |
| **Yahoo via yfinance** | Free, India coverage (NSE `.NS`, indices), 10+ years of history. Isolated in one adapter file so it can be replaced by a licensed vendor. | NSE website scraping (fragile, terms issues); paid APIs (no budget for a prototype). |
| **Indicators computed by us, not taken from a library** | Every formula is visible and unit-tested against hand calculations (Wilder RSI, SMA-seeded EMA, population-σ Bollinger). That makes it defensible in a viva. | TA-Lib (C dependency, Windows install pain); pandas-ta (opaque). |
| **Redis optional** | The app must run on a laptop without Docker. Without Redis: in-memory cache, no schedule, admin triggers run in the background. Health shows Redis as *optional*, so its absence is not "degraded". | Making Redis mandatory. |
| **BullMQ job schedulers** | Cron with timezone, persisted in Redis, survives restarts, no duplicate runs across instances. | `node-cron` (in-process, duplicates if scaled); OS cron. |
| **Socket.IO as a signal, REST for data** | Reuses the cookie-JWT auth and REST caching. A missed socket event costs nothing, because the next fetch is still correct. | Pushing full payloads over sockets (two data paths to secure and keep consistent). |
| **lightweight-charts** for candles, **Recharts** for the rest | Purpose-built financial chart (crosshair, time scale, 2,500 candles smoothly). Recharts is declarative and good for small indicator panels. | One library for everything (Recharts has no candlesticks; TradingView's full library needs a licence). |
| **Freshness labels: DELAYED / EOD, never LIVE** | Yahoo quotes are delayed. Calling them live would be false. | — |

## 5. "Explain the maths you show."

- **% change** = (last − previous close) / previous close × 100. The previous close is our stored prior bar, not Yahoo's `chartPreviousClose` (that refers to the start of the chart range, which is wrong here).
- **Breadth**: advances, declines, A/D ratio over the ECONEX universe, labelled as such, never as "NSE breadth".
- **Sector performance**: equal-weighted mean % change of our stocks in each sector. The official sector index change is shown on hover where an index exists (e.g. NIFTY IT).
- **Period returns** use the *adjusted* close (dividends included). Windows of 1Y or more also report **CAGR** = (P_end/P_start)^(1/years) − 1 (years = calendar days/365; 365.25 for MAX). A window longer than the stored history returns "—".
- **SMA**(n) = mean of the last n closes. **EMA** is seeded with the SMA, then α = 2/(n+1).
- **RSI(14)** uses Wilder smoothing (α = 1/14) of gains and losses: RSI = 100 − 100/(1+RS).
- **MACD** = EMA12 − EMA26; signal = EMA9 of MACD; histogram = MACD − signal.
- **Bollinger** = SMA20 ± 2σ (population σ).
- **ATR(14)** = Wilder average of the true range.
- **Golden/death cross**: the sign of (SMA50 − SMA200) changes. Equal values are not counted as a cross; that bug was found by a unit test and fixed.
- **Realised volatility** = std of daily log returns × √252. **Drawdown** = close / running max − 1.
- **Support/resistance**: swing highs and lows (±5 bars, last 120 bars): the nearest three above and below the last close. These are labelled heuristic levels, not predictions.
- **Signals** describe the *current* state with textbook thresholds ("RSI 39.9, neutral range"). They are explicitly **not forecasts or advice**.

## 6. "What data problems did you find, and what did you do about them?"

I audited the loaded data instead of trusting it. The full detail is in [docs/datasets/D1-D2-market-data.md](../datasets/D1-D2-market-data.md).

| Finding | Root cause | Action |
|---|---|---|
| The latest daily bar had no close for **every** ticker. | Yahoo publishes the final bar late. | Fill it from the quote *only* if the session is over, mark `src: "quote"`, and replace it when the official close arrives. Never forward-fill. |
| RELIANCE dividend yield 0.0%. | Yahoo's `trailingAnnualDividendYield` is wrong for some NSE stocks, and `dividendYield` units changed between yfinance versions. | Compute it ourselves: indicated dividend ₹ ÷ price. RELIANCE is now 0.47%, ITC 5.24%. Unit test added. |
| TMPV −40% on 2025-10-14, VEDL −65% on 2026-04-30. | Demergers that the provider does not adjust. | Flag single-day moves of ≥35% (`price_breaks`) and show a **data-quality warning** on the stock page. Not silently "fixed", because the adjustment ratio is not in the feed. |
| ICICIPRULI has 100 bars and lags one day. | Provider limitation (confirmed with `period="max"`). | Documented. Long-window returns show "—". |
| Debt/equity looks like "44". | Yahoo reports it in percent. | The UI shows 0.44×, labelled. |
| Weekly full rebuild was too slow on Atlas M0 (~20 s per symbol). | Free-tier write throughput. | Rebuild only symbols with a **new** split or dividend, plus a monthly full rebuild. |

## 7. "Show me the code map."

```
ml-service/
  config/universe.json            146 stocks + 16 indices, sectors, version 2026.12-v1
  src/core/db.py                  collections, time-series options, indexes, TTL
  src/market/calendar.py          IST session rules → freshness DELAYED/EOD
  src/market/universe.py          parse/validate the universe file
  src/market/analytics.py         breadth, movers, sectors, returns/CAGR, vol, drawdown, price_breaks
  src/market/prices.py            load stored bars for a symbol/range
  src/market/technicals_service.py  assemble the technicals payload
  src/features/technical.py       indicator formulas
  src/ingestion/yahoo.py          ONLY provider adapter (download, quotes, profiles, dividend yield)
  src/ingestion/transforms.py     pure steps: patch close, docs, actions, snapshot
  src/ingestion/market_pipeline.py  jobs + CLI + run log
  src/api/market.py               POST /ml/ingest/market/{job}, GET …/status, POST /ml/stocks/technicals
backend/src/
  models/market.models.js         read-only models (strictQuery + declared fields)
  services/market.service.js      snapshot → overview, movers, indices, sectors, active
  services/stock.service.js       list, detail, history, fundamentals, technicals (ML proxy)
  jobs/marketJobs.js              BullMQ schedules, trigger, cache invalidation, socket emit
  sockets/index.js                Socket.IO with cookie-JWT handshake
  config/redis.js, utils/cache.js Redis connection + cache with memory fallback
  routes/{market,stock,admin}.routes.js
frontend/src/
  pages/Dashboard, pages/Market/{MarketOverview,Movers}, pages/Stocks/{StockExplorer,StockDetails}
  charts/{PriceChart,IndicatorCharts,ReturnsBars}.jsx, components/market/*
  hooks/{useLiveResource,useMarketUpdates,useDebounce}.js
  components/feedback/DataFooter.jsx   provenance on every widget
```

API added: `GET /api/market/{overview,gainers,losers,indices,sectors,active-stocks}`, `GET /api/stocks`, `GET /api/stocks/:symbol{,/history,/fundamentals,/technicals}`, `POST /api/admin/jobs/:job` and `GET /api/admin/data-sources` (admin only).

## 8. "How did you verify it?"

**Automated tests (all passing):**

| Suite | Count | Covers |
|---|---|---|
| ML (pytest) | 34 | Indicator formulas vs hand calculations; crossovers; analytics (breadth, movers, sectors, returns/CAGR, price breaks); IST calendar and freshness; transforms (patched close, new dividend detected once, snapshot); dividend-yield mapping; API auth, 404, 422 |
| Backend (Jest + Supertest + in-memory Mongo) | 34 | Market and stock endpoints on a seeded time-series collection, validation, 401/403/404, DATA_NOT_READY, regression test for the fundamentals filter bug |
| Frontend (Vitest + RTL) | 13 | Auth flow, market pages render with mocked services, number formatting including negatives |

CI installs only from `requirements*.txt`. I checked that in a fresh virtual environment (34 passed) and with a production build of the frontend.

**Live end-to-end (real Atlas data, ML service, backend with Redis, real browser):**
- Health: API, MongoDB (Atlas), ML service and Redis all **up**. Five BullMQ schedules registered.
- Unauthenticated → 401. A normal user on an admin route → 403. Unknown symbol → 404.
- Overview meta: source label, quote time 2026-12-11 15:39 IST, freshness **EOD**, scope "146/146 stocks quoted".
- An admin-triggered `profiles` job ran through the BullMQ queue in 17.2 s. A Socket.IO client authenticated with the cookie received `market:updated` 11 s after connecting.
- **Bug found by this test:** every stock page showed TCS's fundamentals. Mongoose `strictQuery` silently dropped the `{ symbol }` filter because the read-only schema declared no fields. Fixed by declaring the queried fields. A regression test (two symbols) fails before the fix and passes after.
- Headless-browser screenshots of all six pages, with no console errors. Visual review found and fixed: a sector label overlapping its value, the gainers and losers tables running together, a daily-bar date shown as "5:30 am IST", and negative rupee amounts shown as "₹-2,460" (now "−₹2,460").
- The probe user was deleted afterwards.

**Not yet verified:** a scheduled job firing at its cron time (the queue path was verified with a manual trigger), and `docker compose up` of the full stack (the compose file validates; only the Redis service was started).

## 9. "What are the known limitations?"

- Yahoo data is unofficial and delayed, and is for research use only. A production system would need a licensed feed (e.g. an NSE data vendor). The adapter is a single file to swap.
- Demerger breaks are flagged, not corrected (needs NSE corporate-action ratios).
- Key statistics are the provider's aggregation, with gaps. Phase 3 recomputes ratios from filings.
- The universe is 146 hand-picked companies, not an official index.
- Intraday data is 5-minute delayed quotes only. There are no intraday bars or order book, by design.
- Atlas M0 write speed makes a full rebuild take about 11 minutes.

## 10. "How do I run it?"

```bash
# once: ml-service/.env needs ML_SERVICE_API_KEY and MONGODB_URI (same as backend/.env)
cd ml-service && .venv\Scripts\activate && pip install -r requirements-dev.txt
python -m src.ingestion.market_pipeline bootstrap     # first load only, ~11 min
uvicorn main:app --reload --port 8000

docker compose up -d redis                             # optional; then add REDIS_URL=redis://localhost:6379 to backend/.env
cd backend && npm run dev                              # http://localhost:5000/api/health
npm run make-admin -- you@example.com                  # optional: lets you trigger jobs
cd frontend && npm run dev                             # http://localhost:5173
```

Expected: the dashboard shows NIFTY/SENSEX cards, top gainers and losers with sparklines, market breadth, volatility and sector bars, all footed with "End of day · Source: Yahoo Finance…". Click any company to open its detail page.

## 11. "Can a newcomer understand these pages?" (learning layer, added after client review)

Yes. After the first Phase 2 review, the client asked that **every page and every component explain itself in plain language**. It is built as a reusable system, not as one-off text, so every later phase uses the same parts:

| Piece | What the user sees | Where |
|---|---|---|
| **PageIntro** | Under each page title: one sentence on what the page is for, and a "How to use this page" step list (plus a "Keep in mind" note where needed) | `components/help/PageIntro.jsx` |
| **Explain** | Under every card title: what this section shows. **"Right now:"** one sentence describing today's actual numbers (e.g. "85 of 146 stocks rose (58%) and 61 fell: more risers than fallers…"). **Learn more**: why it matters, how to read it, what it does *not* tell you | `components/help/Explain.jsx`, `CardHeader explain=… reading=…` |
| **Term** | Dotted-underlined words (P/E, Volume, RSI, Market cap…) show a definition on hover, keyboard focus or tap. Screen readers get it as the description | `components/help/Term.jsx` |
| **Beginner explanations switch** | On by default. When off, each explanation collapses to a "What's this?" link, so it is never more than one click away. Stored in the browser only | `hooks/useBeginnerMode.js`, page headers and Settings |
| **Planned modules** | Each future-phase page now says in plain words what the module will do | `MODULE_ABOUT` |

**Content lives in one place.** `content/glossary.js` holds 50+ term definitions, `content/explainers.js` the page and card explanations, and `content/readings.js` the "Right now" sentence functions. One definition per term means "P/E" is explained identically everywhere.

**Honesty rules for the text:** describe, never advise or predict. Call a threshold a "rule of thumb" when it is a convention (RSI 70/30, India VIX bands). Indian units (₹, lakh, crore, NSE/BSE). Each "Right now" function returns *nothing* when its data is missing, so it never invents a sentence. Tests cover all three.

**Tests added:** reading sentences (including the missing-data cases), coverage (every planned module and every page intro has text), the switch (open → collapsed, persisted), and term descriptions. Frontend total: **20 tests**.

**Second client review: "simpler, for someone new to investing".** All text was rewritten for a reader who has never invested. That means short sentences, everyday comparisons ("an index is like a class average", "support is like a floor"), small ₹ examples in a "For example" line, and friendlier headings ("Why should I care?", "Be careful"). Stat labels keep the standard term, so readers learn it, with a plain meaning underneath (e.g. *P/E: ₹ paid for each ₹1 of yearly profit*). The ML service's indicator sentences were simplified the same way.

**"How to read this chart" guide** (`components/help/ChartGuide.jsx`), under the price chart on every company page. It uses that company's current numbers:
1. What the chart covers, e.g. "the last 1 year: from 10 Dec 2025 to 11 Dec 2026 (248 trading days)", and how the price changed, with its highest and lowest close.
2. The time buttons 1M/3M/6M/1Y/3Y/5Y/MAX in words, with the current one highlighted.
3. A labelled drawing of a green and a red candle (open, close, high, low).
4. The O · H · L · C · Vol numbers turned into a sentence.
5. Each SMA line's value and meaning, e.g. "SMA 50 = ₹1,273.08: the average closing price of the last 50 trading days (about 2½ months); today's price is 0.91% above it". Plus what the three lines together usually describe.
6. The Bollinger bands' current "normal range".
7. Volume bars, the latest-price marker, the axes and the TradingView logo.

The RSI, MACD and drawdown charts each get a "Today:" sentence. Past returns get a **"₹10,000 invested … would be worth about ₹X today"** table. All of it is descriptive and marked "past only".

**Rule for later phases:** every new page adds a `PAGE_INTROS` entry, every new card an `EXPLAINERS` key, and new jargon goes into `GLOSSARY`.

## 12. What Phase 3 adds next

ESG data and reliability: the ESG data model, BRSR-oriented disclosure ingestion, ESG scoring with documented methodology, a **data-reliability score kept separate from ESG performance**, our own financial ratios, and the ESG Rankings and Data Reliability pages that are currently placeholders.
