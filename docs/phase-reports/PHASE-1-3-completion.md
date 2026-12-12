# Phases 1–3 Completion Report: Closing the Gaps Against the 10-Module Spec

*Written as I would explain it to an interviewer or client: what was missing, what was added, how each number is calculated, how it was checked, and what is still open.*

> **Status: Done (2026-12-13).** Phases 1–3 (Modules 1, 2 and 3) now cover everything in the frozen 10-module spec, except the market news overview, which needs Module 6. All earlier features are unchanged. Every change is an addition.

---

## 1. "What was missing?"

When the 10-module spec arrived, I compared it item by item with what was built. Seven gaps came out of that comparison:

| Spec item | Module | Gap |
|---|---|---|
| Navigation organised around the 10 modules | Phase 1 | The sidebar followed the old 25-module plan |
| Watchlists | M1 | Missing |
| Benchmark comparison | M2 | Missing |
| Momentum indicator | M2 | Missing |
| Equal-weight vs configured vs PCA weighting, with justification | M3 | Missing |
| Historical ESG trends | M3 | Only one BRSR year was loaded |
| Company comparison, sector-wise view | M3 | Missing |
| Data-source licensing review | M1 | Not written |

## 2. "What did you add?"

### Phase 1: navigation
- The sidebar is grouped by module: *Market · Module 1*, *Stocks · Module 2*, *ESG · Modules 3–5*, *News · Modules 6–7*, *Invest · Modules 8–9*, *Assistant · Module 10*.
- Planned pages show their phase (P4–P9), as before.
- Placeholders outside the scope were removed: macro, controversies, forecasting, rebalancing, simulator and retirement. None of these had been built.
- See [blueprint 13](../blueprint/13-ten-module-alignment.md) for the mapping.

### Module 1: watchlist
- **Data:** a `watchlists` collection owned by Node, with one document per user (`userId` unique). Each item stores `{symbol, addedAt}`, up to 50 items.
- **Prices are not copied into the list.** They are joined from `stocks` when the list is read, so a watchlist never shows a stale copy of a price.
- **API:**
  - `GET /api/watchlist`, `POST /api/watchlist {symbol}`, `DELETE /api/watchlist/:symbol`;
  - all need authentication, and symbols are validated;
  - only real stocks can be added (indices and unknown symbols return 404);
  - adding a duplicate does nothing.
- **UI:** an *Add to watchlist* button on every company page, and a *My Watchlist* page showing price, change, 52-week range, market cap and the date each stock was added.

### Module 2: benchmark comparison
- **API:** `GET /api/stocks/:symbol/benchmark?range=` returns the stock, NIFTY 50, and the stock's sector index (when one is mapped in `universe.json`).
- **Formula:** each series is rebased to 100 on the **first trading day all of them share**:

  `value_t = close_t / close_first_common_day × 100`

- **Price only, on both sides.** Indices are price indices, so the stock's dividends are left out too. The page says this.
- **UI:** a *Compared with the market* section under Historical performance. It shows three lines on one scale with a legend, and the tooltip reads "₹100 → ₹x".

### Module 2: momentum and the indicator table
- **Formula:** Momentum = 20-day rate of change = `(C_t / C_{t−20} − 1) × 100`. It lives in `features/technical.py` with the other indicators, so Phase 5 models can use the same function.
- **New plain sentence:** "The price is 4.1% lower than 20 trading days ago."
- **New table:** *Indicator values*, inside the existing *What the indicators say now* dropdown. It lists SMA 20/50/200 (with % vs price), EMA 12/26, RSI 14, MACD and signal, Bollinger bands, ATR 14, momentum, and historical volatility (20 days and 1 year, annualised).

### Module 3: three weighting methods (`ml-service/src/esg/methods.py`)

All three methods use the **same peer percentiles** and the **same missing-data rule**: a missing item is never treated as zero.

| Method | Weights |
|---|---|
| Configured (production) | Materiality weights from `esg_methodology.json`. Pillars E 35% / S 30% / G 35% |
| Equal | Every item 1, every pillar 1/3. Same shrinkage of partly reported scores toward the peer middle |
| PCA (OECD/JRC Handbook 2008, §6.1) | Data-driven. Details below |

**How PCA turns the data into weights:**
1. It uses only items that at least 70% of rated companies reported.
2. A missing percentile is set to 50, **only for estimating the weights**.
3. It takes the correlation matrix and its eigen-decomposition, and keeps components with eigenvalue > 1 (Kaiser rule).
4. Each item's weight is `w_j ∝ Σ_k (λ_k / Σλ) · loading_jk²`, normalised to sum to 1.
5. A company's PCA score is the weighted mean of the items it actually reported.

Agreement between methods is measured with Spearman rank correlation, the overlap of the top 10, and the mean absolute rank shift.

**Results for FY26 (115 rated companies):**

| Pair | Spearman | Top-10 in common | Average rank move |
|---|---|---|---|
| Configured vs equal | 0.978 | 7 | 5.3 places |
| Configured vs PCA | 0.955 | 7 | 7.5 places |
| Equal vs PCA | 0.961 | 9 | 6.6 places |

PCA kept 6 components. Its weights give the pillars E 49% / S 27% / G 24%.

**Justification for keeping the configured weights:**
- The ranking is robust: Spearman ≥ 0.95 for every pair.
- PCA tilts toward environmental items because those items move together, not because they matter more.
- PCA would weight fatalities 7% while emissions get 9%. Materiality says the opposite for most sectors.
- PCA weights also change whenever the sample changes, which would break year-to-year comparison.
- Equal weights ignore materiality.

The reason is stored alongside the numbers (`selectionReason`) and shown on the page.

**Storage:**
- every `esgscores` document gains `methodScores {weighted, equal, pca}`;
- a new `esgmethodcomparisons` collection holds one document per reporting cycle, with a unique index on (cycle, methodology version).

**API and UI:**
- `GET /api/esg/methods` returns the comparison;
- `GET /api/esg/rankings?method=equal|pca` reorders the rankings;
- the *Scoring Methods* page shows the agreement figures, pillar shares, a per-item weight table and the PCA steps;
- the rankings page gains an *Order by* selector. The official rank and score never change.

### Module 3: historical trend, from the filing's own previous-year column
- Every BRSR filing reports the **previous year** for emissions, energy, water, waste, LTIFR and turnover rate. The parser already extracted these (`previousRaw`). Those figures now become an FY25 record (`basis: "prior_year_column"`).
- **Turnover:** none of the 115 filings report previous-year turnover. I checked every file. So prior-year turnover = current BRSR turnover × (FY25 ÷ FY26 consolidated statement revenue). This keeps each filing's own basis (often standalone). The estimate is labelled wherever it is used. When statement revenue is missing for either year, per-₹-crore items are not computed (111 of 115 companies have both years).
- **Governance and headcount-based items** (women in the workforce, deaths per 10,000 people) are current-year only. So a prior-year record:
  - **never** gets an overall score or a rank;
  - is never marked latest;
  - never overwrites a real filing for that year.
- **Comparing the two years:** the Social score of a prior-year record rests on fewer items (2 of 4). The compare page therefore shows a change **only when a pillar has the same completeness in both years**. Environment is comparable for 93 of 115 companies; Social is not comparable for any.

### Module 3: compare and sectors
- **Compare:** `GET /api/esg/compare?symbols=A,B[,C,D]` (2 to 4 companies, validated). The *Compare Companies* page shows ESG score, E, S, G, rank, reported share, reliability, assurance, year and the change since last year. The selection lives in the URL, so it can be shared.
- **Sectors:** `GET /api/esg/sectors` returns, for each sector, the company count, rated count, median ESG, median E/S/G, and the best and weakest company. The page explains why sector medians are not a "which sector is greener" ranking: sectors with fewer than 5 peers are compared against all companies.

### Data-source review
[data-source-evaluation.md](../datasets/data-source-evaluation.md) covers Yahoo, Finnhub and NSE terms. Conclusions:
- Yahoo is acceptable for a research prototype only.
- NSE prohibits scraping, so we don't scrape it.
- Finnhub may be a news source for Module 6, but its India coverage is unverified.

## 3. "How was it verified?"

**Automated tests:**

| Suite | Before | After | New tests cover |
|---|---|---|---|
| pytest | 81 | 87 | rank-agreement metrics, PCA weights (correlation, coverage filter, too-few-companies case), three-way comparison, prior-year record (turnover estimate, current-year-only items never copied back, a real filing wins), momentum calculated by hand |
| jest | 49 | 58 | watchlist (auth, per-user isolation, duplicates, unknown symbols and indices refused, validation), benchmark (first common day, rebasing, 404), method ordering, method comparison, sector summary, compare |
| vitest | 42 | 51 | navigation covers M1–M10 with no out-of-scope placeholders, watchlist button and page, benchmark legend, indicator table, methods page, sectors page, compare page (including "not comparable") |

The production build passes.

**Real data:**
- The pipeline was re-run: 230 company-years (115 FY26 filings + 115 prior-year records). All 115 latest records are rated.
- Endpoints were checked against the running services. For example, over one year INFY was −24.0%, NIFTY 50 +0.6% and NIFTY IT −9.5%.

**Browser check** (headless Edge, no console errors):
- watchlist add and remove;
- INFY and RELIANCE benchmark charts;
- indicator table;
- methods, sectors and compare pages;
- ESG card year-by-year table with the prior-year note.

The probe user and its watchlist were deleted afterwards.

## 4. "What is still open?"

| Item | Why | When |
|---|---|---|
| Market news overview on the dashboard (M1) | Needs Module 6's news source and sentiment | Phase 5 |
| Shareholding detail (FII / DII / public) | Needs NSE shareholding-pattern XBRL files downloaded by hand into `ml-service/data/raw/shareholding/` | When the files are provided |
| Real earlier-year BRSR filings (FY23–FY25) | Needed for Module 4 labels and a full Governance trend | Before Phase 4 |
| Finnhub India coverage | Needs an API key to test | Phase 5 |
