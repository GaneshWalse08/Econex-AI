# Phase 0 Report — Research & Architecture

*This is written as I would present the project to an interviewer or client. It explains what we are building, why, how the pieces connect, and why each technology was chosen. Details are in [`docs/blueprint/`](../blueprint/00-INDEX.md).*

---

## 1. "What is ECONEX AI, in one minute?"

ECONEX AI is a sustainable-investment intelligence platform for Indian equities. It answers one investor's full chain of questions in one place:

> *What is the market doing → which companies are genuinely sustainable (and how sure are we) → which are financially sound → what is the news saying → who am I as an investor → what should I hold, in what amounts → is my portfolio any good and why → when should it change → am I on track for retirement?*

Each answer is computed by deterministic finance code or a trained, evaluated ML model. An LLM then *explains* those answers in plain language. The LLM never makes up the numbers.

## 2. "Where did this come from?"

It extends our department's paper, *"Sustainable Investment Using ESG Index"*. That paper built a web app combining yfinance stock data, Finnhub green news, MongoDB, and keyword-based NLP ("green tokens", "Green Score", "Green Focus") with a greenwashing check.

When I analysed it critically I found five main gaps:

1. **Keyword counts measure talk, not performance.** A company that writes "sustainable" 200 times scores high. That can even reward greenwashing.
2. **The scoring is opaque.** No weights, no normalization method and no treatment of missing data are described.
3. **There is no evaluation.** The paper reports no metric, baseline or labelled test set, only user feedback.
4. **"Real-time" is overstated.** Yahoo data is delayed.
5. **It has no personalization or portfolio layer**, so it cannot tell *a specific investor* what to do.

So ECONEX AI **keeps** the paper's identity (ESG + greenwashing + green news + stock monitoring, MongoDB, yfinance, Finnhub, FinBERT). It **rebuilds** the scoring on real SEBI BRSR disclosure numbers with transparent maths. It **adds** the investor, portfolio, forecasting and explanation layers.

## 3. "How does the whole system fit together?"

There are four running services plus data stores:

```
React frontend ──REST/WebSocket──► Node/Express backend ──HTTP (internal key)──► Python FastAPI ML service
                                        │      │                                     │
                                     MongoDB  Redis (cache + job queues)           model artifacts, MLflow, DVC
                                        │
                                   AI engine (RAG + LLM + tools) ──► Qdrant vector DB
```

- **The frontend** only talks to the backend. That gives one security boundary, one cache and one rate limiter.
- **The backend** owns *people data*: users, investor profiles, portfolios and feedback. It also handles authorization and orchestration. It never does heavy maths.
- **The ML service** owns *numbers*: ESG scores, technical indicators, forecasts, volatility, optimization and Monte Carlo. Python was chosen because that is where scikit-learn, PyTorch, statsmodels, `arch` (GARCH) and convex optimizers live. Re-implementing them in JavaScript would be slower and less trustworthy.
- **The AI engine** retrieves document evidence and calls the platform's own APIs as *tools*, so every figure in a chatbot answer can be traced to a tool output.
- **MongoDB** stores operational data. Prices go into a *native time-series collection* rather than giant arrays inside company documents.
- **Redis** handles caching with per-source TTLs and BullMQ scheduled jobs (market refresh, news, nightly inference, portfolio monitoring).

**A key design decision is batch inference.** Forecasts for 150 stocks are computed nightly and stored with a model version and timestamp. Pages then load instantly and hosting stays cheap. Only per-user calculations (optimization, retirement simulation) run on demand.

## 4. "Walk me through one user journey."

A user registers and answers about 12 onboarding questions. We score **risk capacity** (objective: horizon, income stability, liquidity) and **risk willingness** (attitude) separately, and take the *more conservative* of the two. A nervous investor with a long horizon is therefore not pushed into aggressive picks, and we never infer risk from age.

The recommender first **filters** stocks by hard constraints (exclusions, liquidity, risk band). It then **ranks** the survivors on ESG, financial quality, risk fit, return characteristics, sector preference and news. The ESG input is discounted when its *data reliability* is low or its *greenwashing risk* is high.

The portfolio maker sends the shortlist to an **ESG-constrained mean-variance optimizer**. It converts the weights into *whole shares at the latest price* and shows the leftover cash. The analyzer then computes Sharpe, Sortino, drawdown, beta, XIRR and sector concentration. Verdict rules turn those numbers into labels such as "High concentration risk", and the LLM writes the explanation from the computed facts only.

Later, a nightly job notices that one stock's governance score fell and a controversy appeared. It proposes a *simulated* swap, but only if the improvement exceeds the transaction cost. **The system never trades.**

## 5. "Why these technologies and not others?"

| Choice | Why | Alternative rejected |
|---|---|---|
| MERN | Project requirement. JSON end to end. One language across frontend and backend. | — |
| Express + Mongoose | Flexible schemas for heterogeneous ESG indicators. Mongo time-series collections for prices. | SQL: ESG indicator sets vary per company and year |
| FastAPI | Async, typed with Pydantic, automatic OpenAPI docs, and the Python ML ecosystem | Flask (no typing or validation built in) |
| Redis + BullMQ | Cache, scheduled and retryable jobs, rate-limit counters in one tool | node-cron (no persistence or retries) |
| Gradient boosting | Strong on tabular finance/ESG data, handles missing values, CPU-friendly | Deep nets on small tabular data |
| LSTM/GRU | The standard sequence baselines, included to *test* whether deep learning helps | Assuming DL wins |
| GARCH | The econometric gold standard that any volatility model must beat | — |
| FinBERT vs VADER | We *measure* the gain of finance-specific language models over a lexicon | Picking FinBERT without evidence (as the paper did) |
| NLI for greenwashing | Greenwashing means "claim vs evidence", which is exactly entailment/contradiction | Using sentiment as a greenwashing proxy (scientifically wrong) |
| Ledoit-Wolf covariance | Sample covariance of 150 stocks is noisy and unstable | Raw sample covariance |
| Qdrant | Fast, filterable vector search, runs in Docker | Pinecone (hosted only) |
| LLM provider abstraction | No vendor lock-in; local models (Ollama) are possible | Hard-coding one vendor |

## 6. "What is genuinely new — your research contribution?"

We do **not** claim novelty just for combining algorithms. The contributions are measurable:
- An **industry-relative ESG score from Indian BRSR data**, with a **separate data-reliability score**. Most ESG tools blur performance and data quality together.
- **Evidence-based greenwashing risk** (claim → evidence → NLI → metric check), tested against a keyword baseline on a **hand-annotated Indian claim set**.
- **Does news improve forecasts for Indian stocks?** Tested with walk-forward validation and a Diebold–Mariano significance test. A "no" is a valid finding.
- **The cost of ESG constraints:** an out-of-sample ESG-vs-Sharpe frontier.

There are ten experiments in total, each with a hypothesis, baseline and metric ([11](../blueprint/11-research-contributions.md)).

## 7. "What did you deliberately *not* promise?"

- **No live prices.** yfinance is delayed, so the UI labels it *DELAYED / END-OF-DAY*.
- **No ESG LSTM yet.** BRSR has only about 3–4 years of history per company, too short for a sequence model. We say so.
- **No fraud allegations.** Greenwashing output is a "potential concern with evidence".
- **No guaranteed returns and no trade execution.** Every recommendation carries a "not investment advice" disclaimer, because we are not SEBI-registered.
- **No invented numbers.** Dataset sizes marked VERIFY are confirmed at download time. Metrics come only from logged runs.

## 8. Phase 0 deliverables

| File | Content |
|---|---|
| `docs/blueprint/00–12` | Full blueprint: paper comparison, architecture, 25 modules, 33-model inventory, 16 datasets, 31 collections, API catalogue, frontend map, RAG design, mathematics, research design, roadmap and risks |
| This report | Interview-style explanation |

**Next: Phase 1 — Foundation.** A working MERN + FastAPI skeleton with real authentication, a backend↔ML-service contract, Docker and tests.
