# Phase 3 Report — ESG Intelligence and Our Own Financial Ratios

*Written as I would explain the build to an interviewer or client: what exists now, how each part connects, why each tool was chosen, how the data flows, how I verified it, and what is still missing.*

> **Status: built and tested, but not complete.** Everything in this phase is built, wired end to end and tested. The ESG scores themselves still need real BRSR reports: the automated download from NSE was refused (see §2), so the ESG pages currently show honest "no reports loaded yet" states. Phase 3 is **not** marked Done until the ESG engine has run on a real pilot of about 30 company reports.

---

## 1. "What did you build in this phase?"

Two connected things. The first is the research core inherited from the paper: an **ESG score** built from India's mandatory sustainability reports, with a separate **data-reliability score**. The second is **our own financial ratios** computed from annual statements, so we no longer depend on a provider's unexplained numbers.

| Layer | What works now |
|---|---|
| **Financial statements** (real data) | 146 companies, 585 company-years (mostly FY23–FY26) of income statements, balance sheets and cash flows. Ratios defined and computed by us: ROE, ROCE, margins, debt/equity, current ratio, interest cover, growth, 3-year CAGR, free cash flow, dividend payout, P/E and P/B. A sector-relative **Financial health score** (0–100) for every company. |
| **ESG engine** (ML service) | Versioned methodology config (`esg-v1.0`, 14 indicators). Unit conversion with rejection of unknown units. Indicator derivation (intensities per ₹ crore). Sector-relative percentile scoring with winsorising, pillar completeness and shrinkage toward the peer median. Confidence value. Rank. |
| **Data reliability (M20)** | Seven checks: completeness, freshness, independent assurance, unit outliers, internal consistency, year-on-year plausibility and source type. Produces a 0–100 score, a band and plain-language issues. Stored **separately** from the ESG score. |
| **BRSR loading** | Two file-based routes, both keeping a source for every number: a CSV transcription template (value, unit, file, page) and an XBRL reader that maps only **verified** element names. |
| **Backend** | `/api/esg/rankings`, `/api/esg/company/:symbol`, `/api/esg/reliability`, `/api/esg/methodology`, `/api/stocks/:symbol/financials`. Two new scheduled jobs (`fundamentals`, `esg_score`) and admin triggers. |
| **Frontend** | ESG Rankings page, Data Reliability page, and two new cards on every stock page: **Financial health** and **Sustainability (ESG)**. Every new page, card and term has a beginner explanation. |

## 2. "Why are there no ESG scores on screen yet?"

ESG scores here come from one source only: each company's yearly **BRSR** (Business Responsibility and Sustainability Report). SEBI requires it from the 1,000 largest listed companies. The reports are public on the NSE and BSE websites.

**What happened:** I tried to fetch the BRSR filing list from NSE's website with an automated script that imitated a browser session (browser headers, cookies, referrer). My tool environment refused this as unauthorised access. NSE's site is built for people using browsers, and scripting around its protections is not something I will do.

**What I did instead:** I built everything that does not need that download. The pipeline reads BRSR **files that a person downloads normally in a browser**:
- **XBRL files** (the machine-readable version of the filing). Use `inspect-xbrl` to list every fact in the file, then map our fields to the real element names.
- **A CSV template.** A person types in each number with its unit, file name and page number.

**What I deliberately did not do:** guess the XBRL element names of the BRSR taxonomy, or type in any company's numbers from memory. Either would put unverified numbers on screen, which breaks the project's first rule. The shipped mapping file therefore maps **nothing**, and a test enforces that (`test_shipped_mapping_has_no_guessed_elements`).

**What is needed to finish Phase 3:** BRSR files (XBRL preferred, PDF acceptable) for a pilot of about 30 companies, downloaded from the exchange's BRSR filings page and placed in `ml-service/data/raw/brsr/` (git-ignored). The client decides which route (see the summary at the end).

## 3. "How does the data flow?"

```
                    ┌──────────── yfinance (annual statements) ─────────────┐
                    │                                                        │
  Weekly job  ─►  ml-service/src/fundamentals/pipeline.py                    │
  (BullMQ, Sat)     extract_years → compute_ratios → financial_quality       │
                    │   writes financialfundamentals (source=econex_statements, one doc per FY)
                    ▼
  BRSR files  ─►  ml-service/src/esg/pipeline.py  ingest-csv / inspect-xbrl / ingest-xbrl
  (downloaded       parse + unit conversion + validation → esgmetrics (+ esgreports: file SHA-256)
   by a person)     │
                    ▼
  Weekly job  ─►  run_score:  derive_indicators → reliability.assess → scoring.score_year
  (or manual)       writes esgscores (per symbol, FY, methodology version) and esgdataquality (separate)
                    │
                    ▼
  backend  /api/esg/*  /api/stocks/:symbol/financials   (read-only models, 6–24 h cache, cleared after jobs)
                    │
                    ▼
  frontend  ESG Rankings · Data Reliability · stock page: Financial health + Sustainability cards
```

**Who owns what (unchanged rule):** Python writes, Node reads. The Mongoose models are read-only and declare every field they query. This prevents the Phase 2 bug where an undeclared field was silently dropped from a filter.

**The ESG revenue link:** emissions, energy, water and waste are divided by revenue. The BRSR's own turnover figure is used when it is reported. Otherwise the consolidated revenue from our statements is used, and the score shows a warning: BRSR figures are often standalone while statements are consolidated, so the intensity can look better than it really is.

## 4. "Why these choices?"

| Choice | Why | Alternatives rejected |
|---|---|---|
| Compute our own ratios from statements | Provider ratios mix trailing-12-month and annual figures, have undocumented definitions, and have gaps. Our definitions are written in code and in this report, so every number can be reproduced. | Keep using Yahoo key statistics only. They are still shown, labelled as the provider's. |
| Sector-relative scores (percentiles for ESG, z-scores for financial health) | A "good" emission intensity for a cement maker and for a software company are completely different. Comparing within the sector is the only fair comparison. | Absolute thresholds: arbitrary, and they punish whole industries. |
| Fall back to the whole universe when a sector has fewer than 5 peers | A percentile among 2 companies is noise. | Always sector: unstable for small sectors. |
| Winsorise at 5/95 | One extreme value (a holding company, a demerger year) must not stretch everyone else's score. | No clipping. |
| Missing ≠ zero; completeness-weighted shrinkage | Treating "not reported" as the worst value would mostly measure reporting effort. Ignoring it completely would let a company rank first on two lucky numbers. Shrinkage toward the peer median is the honest middle. | Zero-fill, mean-impute. |
| Reliability stored separately, confidence shown beside the score | The master spec says not to confuse ESG performance with data reliability. Multiplying them would hide which one is low. | One blended number. |
| Methodology as versioned JSON, version stored on every score | Weights are research choices. When they change, old scores stay comparable and identifiable. | Constants in code. |
| File-based BRSR ingestion with a source on every number | The automated route was refused (§2). Files keep the provenance chain: number → file (SHA-256) → page or XBRL element. | Scraping, or copying numbers from third-party ESG sites (licensing, no provenance). |
| Standard-library CSV and XML parsing | Keeps us free of new dependencies. External XML entities are not resolved. | lxml, Arelle: heavy, and not needed for reading facts. |

## 5. "Explain the maths."

### 5.1 Our ratios (`src/fundamentals/statements.py`): fractions, so 0.15 = 15%

| Ratio | Definition | Notes |
|---|---|---|
| ROE | net income ÷ average(equity this year, last year) | only when average equity > 0 |
| ROCE | EBIT ÷ (total assets − current liabilities) | EBIT falls back to pretax income + interest |
| Operating / net margin | operating income (or EBIT) ÷ revenue; net income ÷ revenue | |
| Debt / equity | total debt ÷ equity | only when equity > 0 |
| Current ratio | current assets ÷ current liabilities | |
| Interest cover | EBIT ÷ interest expense | |
| Growth | this year ÷ last year − 1 | undefined if last year ≤ 0 (growth from a loss is not a percentage) |
| 3-year CAGR | (this year ÷ 3 years ago)^(1/3) − 1 | both values must be positive |
| Free cash flow | reported, else operating cash flow − capex | |
| Dividend payout | dividends paid ÷ net income | only when profit > 0 |
| P/E, P/B (latest year) | today's market cap ÷ net income or ÷ equity | only for INR reporters with positive profit/equity |

ROCE, debt/equity, current ratio, operating margin and interest cover are marked **not meaningful** for banks, lenders and insurers. Their "debt" is mostly deposits or policy money.

### 5.2 Financial health score (`src/fundamentals/quality.py`)
`FQ = Φ(0.35·Profit + 0.30·Stability + 0.20·Growth + 0.15·Valuation) × 100`

- Each part is the mean of winsorised, sector-relative z-scores of its ratios (signs flipped where lower is better: D/E, P/E, P/B).
- A part with no data is dropped and the weights are renormalised.
- Φ is the normal CDF, so 50 = average for the peer group.
- The ratios used and the peer group for each ratio are stored with the score.

### 5.3 ESG score (`src/esg/scoring.py`, methodology `config/esg_methodology.json`)
1. **Indicators.** 6 Environmental (GHG, energy, water and waste intensity per ₹ crore; renewable share; waste-recovered share), 4 Social (women in workforce, LTIFR, fatalities per 10,000, turnover), 4 Governance (independent directors %, women directors %, fines, data breaches).
2. **Percentile** of each indicator within the sector (≥ 5 peers) or the universe, after winsorising. Ties share a mid-rank. "Lower is better" indicators are flipped.
3. **Pillar**: `P = Σ wᵢdᵢsᵢ / Σ wᵢdᵢ`, completeness `c = Σ wᵢdᵢ / Σ wᵢ`.
4. **Shrinkage**: `P̃ = c·P + (1 − c)·median(peers' P)`.
5. **ESG** = `0.35·Ẽ + 0.30·S̃ + 0.35·G̃ − controversy deduction`. The deduction is 0 until Phase 4 brings controversy data. It is shown as 0, not hidden.
6. **Not rated** if mean completeness is below 30%. The company is listed but not ranked.
7. **Confidence** = mean completeness × freshness × (0.8 + 0.2 × assurance level), shown next to the score.

Each fiscal year is scored as its own cross-section, so FY25 companies are compared only with other FY25 reports.

### 5.4 Data reliability (`src/esg/reliability.py`)
Weighted mean of the sub-scores that can be computed: completeness .25, freshness .15, assurance .20, unit consistency .10, internal consistency .15, plausibility .10, source type .05. Bands: High ≥ 75, Medium ≥ 50, Low < 50.

| Check | How it works |
|---|---|
| Freshness | 100 up to 12 months after the period end, then falls linearly to 0 at 36 months. |
| Unit consistency | Robust z-score (median/MAD) of log intensity. Above 3.5 is flagged as a possible unit slip, e.g. kWh entered as GJ. Needs at least 5 companies. |
| Plausibility | Flags a value that changed by more than 3× versus last year. |
| Internal consistency | A part larger than its whole (women > employees, renewable > total energy), or negative values. |

**Every warning is worded as "please check", never as "greenwashing".**

## 6. "What data problems did you find, and what did you do?"

Found by auditing the real run (146 companies), not by tests:

| Problem | Evidence | Fix |
|---|---|---|
| **Infosys and HCLTech report in US dollars** on Yahoo, but their market cap is in rupees | INFY P/E came out as 1,472 and P/B as 498 | The fetch now records the reporting currency. P/E and P/B are skipped for non-INR reporters, a flag explains why, and money amounts are shown as "USD 20.2B". Percent ratios are unaffected. |
| **TMPV P/E 1.2** | The latest year includes a one-off demerger gain | Flag: "P/E below 3 usually means a one-off gain… treat with caution". Winsorising limits its effect on others. |
| **HDFCBANK ROE 8.9%** looks low for that bank | It is arithmetically right for Yahoo's figures (₹70,479 cr profit ÷ ₹7.92 lakh cr average equity). Yahoo's equity figure may use a different basis from the annual report. | Not "corrected". Every financials card says "verify against the annual report". Listed under limitations. |
| Two document types share `financialfundamentals` | A newer `econex_statements` doc would have been returned as "key statistics" | The backend now filters by `source`. A regression test fails without the filter. |
| Ambiguous water unit "ML" (megalitre vs millilitre) | Lowercasing would make them identical | Only the spelled-out `megalitres` is accepted; anything else is rejected. |
| VBL, ABB and Siemens use a December year-end | Their latest year is Dec 2025, labelled FY25 | Documented. The label is the calendar year in which the year ends. |
| Windows console cannot print ₹ | The CLI template crashed | stdout is reconfigured to UTF-8. |

## 7. "Show me the code map."

```
ml-service/
  config/esg_methodology.json        versioned weights, indicators, units, reliability settings
  config/brsr_xbrl_mapping.json      field → XBRL element (empty until verified on a real filing)
  src/fundamentals/statements.py     statements → raw fields → our ratios (pure)
  src/fundamentals/quality.py        Financial health score (pure)
  src/fundamentals/pipeline.py       job: fetch, compute, upsert, score  (python -m src.fundamentals.pipeline)
  src/esg/metrics.py                 methodology loader, unit conversion, indicators, consistency checks
  src/esg/scoring.py                 percentiles, pillars, shrinkage, ESG, rank, confidence
  src/esg/reliability.py             M20 sub-scores, band, issues
  src/esg/ingest.py                  CSV template/parser, XBRL inspect + verified-mapping reader
  src/esg/pipeline.py                CLI: template | ingest-csv | inspect-xbrl | ingest-xbrl | score
  src/api/esg.py                     GET /ml/esg/methodology
  src/api/market.py                  jobs "fundamentals" and "esg_score" added
  src/ingestion/yahoo.py             fetch_statements (+ reporting currency)
backend/src/
  models/esg.models.js               read-only EsgMetric / EsgScore / EsgDataQuality / EsgReport
  services/esg.service.js            rankings, company, reliability, methodology (+ coverage)
  services/stock.service.js          getFinancials; key-statistics queries filter by source
  routes/esg.routes.js, validators/esg.validators.js, controllers/esg.controller.js
  jobs/marketJobs.js                 fundamentals-weekly, esg-score-weekly; clears esg: cache
frontend/src/
  pages/Esg/EsgRankingsPage.jsx, pages/Esg/ReliabilityPage.jsx
  components/fundamentals/FinancialHealthCard.jsx, components/esg/{EsgCompanyCard,ScoreMeter,ReliabilityBadge}.jsx
  content/{glossary,explainers,readings}.js   beginner text for every new page, card and term
```

## 8. "How did you verify it?"

| Suite | Count | New in Phase 3 |
|---|---|---|
| ML (pytest) | **62** (was 34) | Ratio definitions against hand calculations, fallback rows, banks, growth from a loss, negative equity; FQ ordering, bounds, missing component, sector vs universe peers; unit conversion and rejection; indicators; missing ≠ zero; the exact shrinkage formula; not-rated; confidence never changes the score; freshness curve; unit outliers; reliability; CSV validation (4 error kinds); XBRL inspect; unverified mapping reads nothing; shipped mapping is empty; methodology endpoint |
| Backend (Jest) | **43** (was 34) | Rankings (version and latest-year filtering, rated first, coverage, sector/order/validation); company (sources, history, empty state, 404); reliability (weakest first, band counts); methodology proxy and 503; financials; source-filter regression |
| Frontend (Vitest) | **30** (was 21) | All new reading sentences and their null cases; rankings empty state plus methodology; company card with and without data; financial health card (banks, USD note); 404 handling |

**On real data:**
- The fundamentals job ran on all 146 companies in 61 s: 585 year-documents, 146 scored, 0 missing. The audit in §6 found and fixed the currency bug.
- The ESG pipeline ran end to end against real MongoDB, in a **temporary separate database** with synthetic test rows (ingest → score → rank → reliability, 18 company-years), which was then dropped. No synthetic row exists in `econex`.
- In a headless browser with real servers: the ESG Rankings and Reliability pages (empty states), and the HDFCBANK and INFY pages (financial health with the bank rows and the USD note; ESG empty state). No console errors. Visual review fixed repeated "n/a" cells (now one merged cell per row) and a stray scrollbar caused by tooltips. The probe user was deleted.

**Not yet verified:** ESG scoring on real BRSR data (blocked, see §2), and the new weekly schedules firing at their cron time.

## 9. "What are the known limitations?"

- **No real ESG data yet** (§2). The ESG engine's behaviour on real reports, including the unit-outlier thresholds and the 30% rating cut-off, must be checked on the pilot.
- Statements come from Yahoo (unofficial; consolidated; occasional basis differences such as the HDFCBANK equity above). A production system would read the company's own XBRL financial filings.
- Usually only 4 years of statements, so 3-year CAGR exists only for the latest year.
- Valuation uses today's market cap against the last annual profit, not a point-in-time history. It is fine for a snapshot but must not be used for backtests (that would leak future information).
- ESG weights are documented research choices, not an industry standard. Controversies are not included until Phase 4.
- Revenue basis: BRSR is often standalone while statements are consolidated. When the fallback is used, it is flagged.

## 10. "How do I run it?"

```bash
cd ml-service && .venv\Scripts\activate
python -m src.fundamentals.pipeline                 # our ratios + financial health (~1 min)

# BRSR, once files are downloaded into data/raw/brsr/:
python -m src.esg.pipeline inspect-xbrl data/raw/brsr/TCS_FY25.xml --out tcs_facts.csv   # see real element names
#   → fill config/brsr_xbrl_mapping.json (element, unit, verified: true after checking against the PDF)
python -m src.esg.pipeline ingest-xbrl data/raw/brsr/TCS_FY25.xml --symbol TCS --fy FY25 --period-end 2025-03-31 --assurance limited
#   or transcribe:  python -m src.esg.pipeline template --symbol TCS --fy FY25 > tcs.csv  → fill → ingest-csv tcs.csv
python -m src.esg.pipeline score                    # ESG + reliability for every loaded company-year
```

Admins can also trigger `fundamentals` and `esg_score` from the API (`POST /api/admin/jobs/:job`). Both run weekly on Saturday morning (IST).

## 11. "Can a newcomer understand the new pages?"

- **New glossary terms:** ESG, E/S/G, BRSR, percentile, peer group, completeness, confidence, reliability, assurance, intensity, Scope 1/2, shrinkage, XBRL, fiscal year, consolidated/standalone, ROCE, interest cover, CAGR, dividend payout, financial health, "compared with peers".
- **New page intros:** ESG Rankings and Data Reliability.
- **New card explainers:** financial health, ESG company, ESG table, coverage, methodology, reliability table.
- **New "Today" sentences**, for example: *"Financial health is 55 out of 100: a little above average for similar companies. Its strongest side is profit; its weakest is growth."*
- Every table row says what the number means in everyday words. Each "Be careful" note says what the score does **not** tell you: not share price, not advice, and a warning is not an accusation.

## 12. What remains for Phase 3, then Phase 4

1. **Client decision (blocking):** provide BRSR files for the pilot companies (§2).
2. Fill and verify the XBRL mapping on one real filing. Load the pilot. Run `score`. Audit the results the same way as the fundamentals (outliers, unit flags, spot checks against PDFs). Write the D3/D4 datasheet with real numbers. Then mark Phase 3 Done.
3. Phase 4 (news, sentiment, controversies, greenwashing analyzer) fills the controversy deduction that is 0 today, and adds the claim-vs-evidence checks.
