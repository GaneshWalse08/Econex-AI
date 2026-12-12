# Phase 3 Report — ESG Intelligence and Our Own Financial Ratios

*Written as I would explain the build to an interviewer or client: what exists now, how each part connects, why each tool was chosen, how the data flows, how I verified it, and what is still missing.*

> **Status: Done (2026-12-12).** The ESG engine now runs on **real data**: 115 BRSR XBRL filings (reporting year 2025-26) that the client downloaded and supplied. All 115 companies are scored and ranked, each with a separate data-reliability assessment, and every number traces back to a file (SHA-256) and an XBRL element. Auditing the real data found 10 numbers that cannot be true (wrong units, or "not measured" filed as zero). They are now flagged and kept out of the scores instead of being ranked "best in class" (§6.2). Methodology is now `esg-v1.1` (§5.3).

---

## 1. "What did you build in this phase?"

Two connected things. The first is the research core inherited from the paper: an **ESG score** built from India's mandatory sustainability reports, with a separate **data-reliability score**. The second is **our own financial ratios** computed from annual statements, so we no longer depend on a provider's unexplained numbers.

| Layer | What works now |
|---|---|
| **Financial statements** (real data) | 146 companies, 585 company-years (mostly FY23–FY26) of income statements, balance sheets and cash flows. Ratios defined and computed by us: ROE, ROCE, margins, debt/equity, current ratio, interest cover, growth, 3-year CAGR, free cash flow, dividend payout, P/E and P/B. A sector-relative **Financial health score** (0–100) for every company. |
| **ESG engine** (ML service) | Versioned methodology config (`esg-v1.1`, 14 indicators). Unit conversion with rejection of unknown units. Indicator derivation (intensities per ₹ crore). Sector-relative percentile scoring with winsorising, pillar completeness and shrinkage toward the peer median. Confidence value. Rank. |
| **Data reliability (M20)** | Seven checks: completeness, freshness, independent assurance, unit outliers, internal consistency, year-on-year plausibility and source type. Produces a 0–100 score, a band and plain-language issues. Stored **separately** from the ESG score. |
| **BRSR loading** | Two file-based routes, both keeping a source for every number: a CSV transcription template (value, unit, file, page) and an XBRL reader that maps only **verified** element names. |
| **Backend** | `/api/esg/rankings`, `/api/esg/company/:symbol`, `/api/esg/reliability`, `/api/esg/methodology`, `/api/stocks/:symbol/financials`. Two new scheduled jobs (`fundamentals`, `esg_score`) and admin triggers. |
| **Frontend** | ESG Rankings page, Data Reliability page, and two new cards on every stock page: **Financial health** and **Sustainability (ESG)**. Every new page, card and term has a beginner explanation. |

## 2. "Where does the ESG data come from?"

ESG scores here come from one source only: each company's yearly **BRSR** (Business Responsibility and Sustainability Report). SEBI requires it from the 1,000 largest listed companies, and it is filed with the exchanges in a machine-readable format (XBRL).

**How the files arrived.** An automated download from NSE's website that imitated a browser session was refused by my tool environment as unauthorised access. I did not work around that. Instead, the client downloaded the filings normally in a browser and placed **115 XBRL files** in `ml-service/data/raw/brsr/` (git-ignored, about 99 MB). The pipeline never downloads anything itself.

**What is in the 115 files** (read from inside the files, since the file names do not identify the company):

| Property | Value |
|---|---|
| Companies | 115 of our 146-stock universe, one filing each, no duplicates |
| Reporting period | 112 cover Apr 2025 – Mar 2026. ABB and VBL report on the calendar year (Jan–Dec 2025). Siemens' filing covers 18 months (Oct 2024 – Mar 2026); this is flagged on its card, and its intensities (per ₹ crore of the same 18 months' turnover) remain comparable. |
| Boundary | 81 standalone (the listed company only), 34 consolidated (the group) |
| Independent assurance of the core figures | 114 "reasonable", 1 "limited" |
| Identification | 114 carry their NSE symbol. One VBL file has none and is matched on its exact company name; fuzzy matching is not used. |

**No guessing of the format.** The XBRL mapping (`config/brsr_xbrl_mapping.json`) was written by reading the real filings: every element name, every dimension (for example *female* × *workers*), and every unit seen in the files. A field is read only if its rule is marked `verified`. A test checks that the shipped mapping uses only real fields, and that independent directors, which BRSR does not report (see §5.3), are declared *not available* rather than guessed.

## 3. "How does the data flow?"

```
                    ┌──────────── yfinance (annual statements) ─────────────┐
                    │                                                        │
  Weekly job  ─►  ml-service/src/fundamentals/pipeline.py                    │
  (BullMQ, Sat)     extract_years → compute_ratios → financial_quality       │
                    │   writes financialfundamentals (source=econex_statements, one doc per FY)
                    ▼
  BRSR XBRL   ─►  ml-service/src/esg/pipeline.py  ingest-xbrl <folder>   (or ingest-csv for hand transcription)
  (downloaded       brsr_xbrl.extract: facts + contexts + dimensions → mapped fields, units from each fact,
   by a person)     prior-year column, assurance level → esgmetrics (+ esgreports: file SHA-256)
                    │
                    ▼
  Weekly job  ─►  run_score:  revenue scale check → derive_indicators → reliability.assess (flags + exclusions)
  (or manual)       → scoring.score_year (one BRSR reporting cycle at a time)
                    writes esgscores (per symbol, FY, methodology version) and esgdataquality (separate)
                    │
                    ▼
  backend  /api/esg/*  /api/stocks/:symbol/financials   (read-only models, 6–24 h cache, cleared after jobs)
                    │
                    ▼
  frontend  ESG Rankings · Data Reliability · stock page: Financial health + Sustainability cards
```

**Who owns what (unchanged rule):** Python writes, Node reads. The Mongoose models are read-only and declare every field they query. This prevents the Phase 2 bug where an undeclared field was silently dropped from a filter.

**The ESG revenue link:** emissions, energy, water and waste are divided by revenue. The BRSR's own turnover figure is used when it is plausible. Thirteen filings put their **crore** figure under a **rupee** tag (for example Infosys filed 136,592, which as rupees would be ₹0.01 crore). Such a figure is read as crores **only** when our own annual-statement revenue for that year agrees within 0.5–2×. Otherwise the statement revenue is used and flagged, or the intensity is not computed. Nothing is rescaled on a hunch (§6.2).

**After a command-line run** the API cache must be cleared (`npm run cache:clear -- esg:` in `backend/`); the scheduled jobs do this themselves.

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
1. **Indicators.** 6 Environmental (GHG, energy, water and waste intensity per ₹ crore; renewable share; waste-recovered share), 4 Social (women in workforce, LTIFR, fatalities per 10,000, turnover), 4 Governance (women directors %, fines and penalties, data breaches, disciplinary actions for bribery or corruption).
   **Change in `esg-v1.1`:** v1.0 used *independent-director share*, but the BRSR filings do not contain the number of independent directors (it is in a different SEBI report). Rather than leave a 20%-weight hole in every company's G score, it was replaced by *disciplinary actions for bribery or corruption*, which BRSR does report (Principle 1). LTIFR is the higher of the employee and worker rates, so a company cannot look safe by reporting only its office staff. The change was made before any score was published, and the version is stored on every score.
2. **Percentile** of each indicator within the sector (≥ 5 peers) or the universe, after winsorising. Ties share a mid-rank. "Lower is better" indicators are flipped.
3. **Pillar**: `P = Σ wᵢdᵢsᵢ / Σ wᵢdᵢ`, completeness `c = Σ wᵢdᵢ / Σ wᵢ`.
4. **Shrinkage**: `P̃ = c·P + (1 − c)·median(peers' P)`.
5. **ESG** = `0.35·Ẽ + 0.30·S̃ + 0.35·G̃ − controversy deduction`. The deduction is 0 until Phase 4 brings controversy data. It is shown as 0, not hidden.
6. **Not rated** if mean completeness is below 30%. The company is listed but not ranked.
6a. **Excluded items.** An indicator flagged as a probable error (§5.4) gets no percentile and counts as *not disclosed* for completeness, so a wrong unit can never rank a company first.
7. **Confidence** = mean completeness × freshness × (0.8 + 0.2 × assurance level), shown next to the score.

Companies are compared within one **BRSR reporting cycle**: the Indian financial year in which their reporting period ends. A Jan–Dec 2025 reporter (ABB, VBL) therefore competes with the Apr 2025 – Mar 2026 reporters. The first real run grouped by fiscal-year label instead and produced a meaningless two-company "FY25" ranking; the audit caught it (§6.2). Ties in score are broken by symbol, the same way the API sorts.

### 5.4 Data reliability (`src/esg/reliability.py`)
Weighted mean of the sub-scores that can be computed (settings in the methodology file): completeness .25, freshness .15, assurance .20, unit consistency .10, internal consistency .15, plausibility .10, source type .05. Bands: High ≥ 75, Medium ≥ 50, Low < 50.

| Check | How it works |
|---|---|
| Freshness | 100 up to 12 months after the period end, then falls linearly to 0 at 36 months. |
| Unit consistency | Robust z-score (median/MAD) of log intensity. Above 3.5 is flagged as a possible unit slip, e.g. kWh entered as GJ. Needs at least 5 companies. |
| Plausibility | (a) A reported **amount** that changed by more than 3× versus the previous year. The comparison uses the filing's own prior-year column and absolute amounts, not intensities, so a change of revenue basis cannot fake a jump. (b) **Headcount floors**: a value physically impossible for the company's own number of employees: water below 1 kl per person per year, energy below 0.5 GJ, or Scope 1+2 below 0.05 t when most energy is non-renewable. These are flagged and the intensity is left out of the score. |
| Cap | If any item had to be left out as a probable error, reliability is capped at 74, so the band cannot be "High". |
| Internal consistency | A part larger than its whole (women > employees, renewable > total energy), or negative values. |

**Every warning is worded as "please check", never as "greenwashing".**

## 6. "What data problems did you find, and what did you do?"

### 6.1 Financial statements (146 companies)

Found by auditing the real run, not by tests:

| Problem | Evidence | Fix |
|---|---|---|
| **Infosys and HCLTech report in US dollars** on Yahoo, but their market cap is in rupees | INFY P/E came out as 1,472 and P/B as 498 | The fetch now records the reporting currency. P/E and P/B are skipped for non-INR reporters, a flag explains why, and money amounts are shown as "USD 20.2B". Percent ratios are unaffected. |
| **TMPV P/E 1.2** | The latest year includes a one-off demerger gain | Flag: "P/E below 3 usually means a one-off gain… treat with caution". Winsorising limits its effect on others. |
| **HDFCBANK ROE 8.9%** looks low for that bank | It is arithmetically right for Yahoo's figures (₹70,479 cr profit ÷ ₹7.92 lakh cr average equity). Yahoo's equity figure may use a different basis from the annual report. | Not "corrected". Every financials card says "verify against the annual report". Listed under limitations. |
| Two document types share `financialfundamentals` | A newer `econex_statements` doc would have been returned as "key statistics" | The backend now filters by `source`. A regression test fails without the filter. |
| Ambiguous water unit "ML" (megalitre vs millilitre) | Lowercasing would make them identical | Only the spelled-out `megalitres` is accepted; anything else is rejected. |
| VBL, ABB and Siemens use a December year-end | Their latest year is Dec 2025, labelled FY25 | Documented. The label is the calendar year in which the year ends. |
| Windows console cannot print ₹ | The CLI template crashed | stdout is reconfigured to UTF-8. |

### 6.2 Real BRSR data (115 filings)

| Problem | Evidence | Decision |
|---|---|---|
| **"MtCO2e" means metric tonnes, not megatonnes** | 61 filings tag emissions as MtCO2e. Read as megatonnes, Eternal (a food-delivery platform) would emit 25.6 million tonnes and UltraTech 88.9 million *million* tonnes, more than the whole world. As tonnes, cement, power and steel line up with each other and with the companies' own disclosures. | Mapping rule `MtCO2e → tCO2e`, documented with the evidence. The ambiguous "mtco2e = 10⁶" alias was removed from the unit table. |
| **Tata Steel is the exception** | It filed 64 and 5 "MtCO2e", which only make sense as million tonnes (0.001 t per ₹ crore for a steelmaker). | Not reinterpreted for one company on a guess. The universe outlier check flags it, and the GHG item is left out of its score until checked. |
| **Energy tagged in joules** | JSW Energy and Bajaj Holdings tag energy as "J". A power producer using a few million joules (about one household's day) is impossible. | Unit `J` rejected; the field stays missing and the filing problem is shown. |
| **Turnover filed in crore under a rupee tag** | 13 filings, e.g. Infosys filed 136,592 (its revenue in ₹ crore) under a rupee tag. | Accepted as crores only when the annual statements confirm the scale (11 companies). Indus Towers filed a value 10× our statements, so it is not trusted; statement revenue is used, flagged. Infosys is not corrected: our statements for it are in USD, so nothing can confirm the crore reading. Its four per-₹-crore items stay uncomputed and it is rated on the remaining items (completeness 78%). |
| **Impossible for the headcount** | Bajaj Finance (155,000 staff), Bajaj Finserv, Cholamandalam and Bajaj Holdings report **0 kl** of water; Coal India 6,434 kl for 511,000 people; Torrent Pharma 1.05 kl; Eternal 463 GJ of energy for 7,539 people (about 17 kWh per person per year). | Headcount floors (§5.4): 10 values flagged in 8 companies and left out of the score. Eternal fell from #1 to #25, which is exactly why the check exists. |
| **Calendar-year reporters** | ABB and VBL formed their own two-company "FY25" group ("rank 1 of 2"). | Group by BRSR reporting cycle (§5.3). |
| **Fines rows** | Filings contain placeholder rows "None / 0". | Count only rows with an amount above zero; no rows = none reported. |
| **Turnover rate as a fraction** | 0.0102–0.5928 | Multiplied by 100. |
| **Waste recovered > waste generated** | GMR Airports, Hindalco, Tata Steel, OFSS, Adani Power, TVS Motor | Kept as reported (recovery can include stock from earlier years) and flagged under "Adds up". |
| **Year-on-year jumps** | 63 companies have at least one amount that moved more than 3×, e.g. TMPV (the Tata Motors demerger: everything fell about 4×) and Waaree (fast expansion). | Shown as "please check" warnings, never as accusations. |
| **Standalone vs consolidated, gross income for banks** | BRSR turnover differs from Yahoo's revenue: banks 1.7–2.7× (gross income), standalone filers 0.1–0.3× (Dixon, ONGC, Grasim, ...). | Kept as reported, since the filing's own turnover matches its own emissions boundary. The card says whether the report is standalone or consolidated. |

## 7. "Show me the code map."

```
ml-service/
  config/esg_methodology.json        versioned weights, indicators, units, reliability settings
  config/brsr_xbrl_mapping.json      field → XBRL element + dimensions + combine rule (written from 115 real filings)
  src/fundamentals/statements.py     statements → raw fields → our ratios (pure)
  src/fundamentals/quality.py        Financial health score (pure)
  src/fundamentals/pipeline.py       job: fetch, compute, upsert, score  (python -m src.fundamentals.pipeline)
  src/esg/metrics.py                 methodology loader, unit conversion, indicators, consistency checks
  src/esg/scoring.py                 percentiles, pillars, shrinkage, ESG, rank, confidence
  src/esg/reliability.py             M20 sub-scores, band, issues
  src/esg/brsr_xbrl.py               BRSR XBRL reader: contexts, dimensions, units, sum/max/countRows rules, prior year, assurance
  src/esg/ingest.py                  CSV template/parser, XBRL fact inspector
  src/esg/pipeline.py                CLI: template | ingest-csv | inspect-xbrl | ingest-xbrl <file|folder> | score
                                     symbol matching, revenue scale check, reporting cycles
  src/api/esg.py                     GET /ml/esg/methodology
  src/api/market.py                  jobs "fundamentals" and "esg_score" added
  src/ingestion/yahoo.py             fetch_statements (+ reporting currency)
backend/src/
  models/esg.models.js               read-only EsgMetric / EsgScore / EsgDataQuality / EsgReport
  services/esg.service.js            rankings, company, reliability, methodology (+ coverage)
  services/stock.service.js          getFinancials; key-statistics queries filter by source
  routes/esg.routes.js, validators/esg.validators.js, controllers/esg.controller.js
  jobs/marketJobs.js                 fundamentals-weekly, esg-score-weekly; clears esg: cache
  scripts/clearCache.js              npm run cache:clear -- esg:   (after a command-line scoring run)
frontend/src/
  pages/Esg/EsgRankingsPage.jsx, pages/Esg/ReliabilityPage.jsx
  components/fundamentals/FinancialHealthCard.jsx, components/esg/{EsgCompanyCard,ScoreMeter,ReliabilityBadge}.jsx
  content/{glossary,explainers,readings}.js   beginner text for every new page, card and term
```

## 8. "How did you verify it?"

| Suite | Count | New in Phase 3 |
|---|---|---|
| ML (pytest) | **67** (was 34) | Ratio definitions against hand calculations, fallback rows, banks, growth from a loss, negative equity; FQ ordering, bounds, missing component, sector vs universe peers; unit conversion and rejection; indicators; missing ≠ zero; the exact shrinkage formula; not-rated; confidence never changes the score; freshness curve; unit outliers; reliability; CSV validation (4 error kinds); BRSR XBRL extraction on a synthetic dimensional filing (exact dimensions, sum, max, zero-amount fine rows ignored, MtCO2e as tonnes, J rejected, fraction → %, unverified rule ignored, prior year); revenue scale rule; symbol and exact-name matching; reporting cycles; flagged items excluded from scoring; headcount floors; reliability cap; shipped mapping structure; methodology endpoint |
| Backend (Jest) | **43** (was 34) | Rankings (version and latest-year filtering, rated first, coverage, sector/order/validation); company (sources, history, empty state, 404); reliability (weakest first, band counts); methodology proxy and 503; financials; source-filter regression |
| Frontend (Vitest) | **30** (was 21) | All new reading sentences and their null cases; rankings empty state plus methodology; company card with and without data (including the "left out until checked" note and standalone/consolidated); financial health card (banks, USD note); 404 handling |

**On real data:**
- The fundamentals job ran on all 146 companies in 61 s: 585 year-documents, 146 scored, 0 missing. The audit in §6 found and fixed the currency bug.
- **BRSR on real data:** all 115 files ingested into `econex` (2,066 values, about 4 minutes), 115 companies scored and rated in one FY26 cycle. ESG scores range from 23.7 to 69.7 (median 49.7). Reliability: 107 High, 8 Medium (all 8 have excluded items). Each finding in §6.2 came from this audit: per-sector tables of emissions, energy and water against turnover and headcount.
- In a headless browser with real servers and real BRSR data: the ESG Rankings page (115 companies, rank column agrees with row order after a tie-break fix), the Data Reliability page (least reliable first), and the ESG cards of ETERNAL (three items left out with plain reasons, reliability Medium), TORNTPHARM and TCS. No console errors. Earlier in the phase: the HDFCBANK and INFY pages (financial health with the bank rows and the USD note; ESG empty state). No console errors. Visual review fixed repeated "n/a" cells (now one merged cell per row) and a stray scrollbar caused by tooltips. The probe user was deleted.

**Not yet verified:** the weekly schedules firing at their cron time. The XBRL values were not spot-checked against the human-readable PDF reports (none were supplied). The mapping was built from the XBRL alone.

## 9. "What are the known limitations?"

- **One year of BRSR.** Only the 2025-26 filings are loaded, so there is no score history yet. The filing's own prior-year column is used only for the "Steady" check, not to create FY25 scores.
- **115 of 146 companies** have ESG data. The other 31 are shown as "no report loaded", never as zero.
- **Reliability differs little between companies.** These are recent, machine-readable, mostly reasonably-assured filings, so most companies score High. That is a true property of this batch, not a sign the check is broken. Reliability says the numbers are complete and consistent; it does not prove they are true. Eternal's figures were internally consistent and still physically impossible.
- The headcount floors are deliberately low. They catch impossible values, not merely suspicious ones.
- Some BRSR filings are standalone, others consolidated, so the totals of companies with large subsidiaries are not fully comparable. Intensities (per ₹ crore of the same filing's turnover) reduce, but do not remove, this.
- Statements come from Yahoo (unofficial; consolidated; occasional basis differences such as the HDFCBANK equity above). A production system would read the company's own XBRL financial filings.
- Usually only 4 years of statements, so 3-year CAGR exists only for the latest year.
- Valuation uses today's market cap against the last annual profit, not a point-in-time history. It is fine for a snapshot but must not be used for backtests (that would leak future information).
- ESG weights are documented research choices, not an industry standard. Controversies are not included until Phase 4.
- Revenue basis: when the BRSR turnover is unusable, consolidated statement revenue is used and flagged (one company, Indus Towers).

## 10. "How do I run it?"

```bash
cd ml-service && .venv\Scripts\activate
python -m src.fundamentals.pipeline                 # our ratios + financial health (~1 min)

# BRSR XBRL files downloaded into data/raw/brsr/ (company and year are read from inside each file):
python -m src.esg.pipeline ingest-xbrl data/raw/brsr          # whole folder, ~4 min for 115 files
python -m src.esg.pipeline score                              # ESG + reliability, all reporting cycles
cd ../backend && npm run cache:clear -- esg:                  # so the API serves the new scores at once

# Optional: list every fact in one filing, or transcribe a PDF by hand
python -m src.esg.pipeline inspect-xbrl data/raw/brsr/<file>.xml --out facts.csv
python -m src.esg.pipeline template --symbol TCS --fy FY26 --period-end 2026-03-31 > tcs.csv   # fill → ingest-csv tcs.csv
```

Admins can also trigger `fundamentals` and `esg_score` from the API (`POST /api/admin/jobs/:job`). Both run weekly on Saturday morning (IST).

## 11. "Can a newcomer understand the new pages?"

- **New glossary terms:** report boundary (standalone vs consolidated, with a ₹ example), ESG, E/S/G, BRSR, percentile, peer group, completeness, confidence, reliability, assurance, intensity, Scope 1/2, shrinkage, XBRL, fiscal year, consolidated/standalone, ROCE, interest cover, CAGR, dividend payout, financial health, "compared with peers".
- **New page intros:** ESG Rankings and Data Reliability.
- **New card explainers:** financial health, ESG company, ESG table, coverage, methodology, reliability table.
- **New "Today" sentences**, for example: *"Financial health is 55 out of 100: a little above average for similar companies. Its strongest side is profit; its weakest is growth."*
- A **"Left out until checked"** note on the ESG card names any item kept out of the score and why, in plain words (for example "0.126 kl per person per year … below drinking and washroom use alone").
- Every table row says what the number means in everyday words. Each "Be careful" note says what the score does **not** tell you: not share price, not advice, and a warning is not an accusation.

## 12. What comes next

1. **Phase 4** (news, sentiment, controversies, greenwashing analyzer) fills the controversy deduction that is 0 today, and adds claim-vs-evidence checks. A low ESG score or a reliability warning will **not** be labelled greenwashing on its own.
2. Load the FY25 BRSR filings (the same download, previous year) to give every company a score history and a second "Steady" comparison.
3. Spot-check the flagged companies (Tata Steel, Torrent Pharma, Coal India, Eternal, the Bajaj group's water) against their PDF reports, then clear or keep each exclusion.
