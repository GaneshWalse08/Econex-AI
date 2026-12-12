# Phase 3.5 Report: A Simpler, Transparent Company Page (before Phase 4)

*Written as I would explain the change to an interviewer or client: why it was needed, what changed, where every number comes from, how it was verified, and what is still missing.*

> **Status: Done (2026-12-13).** Every company page now follows the order most Indian investors already know: overview with 9 key numbers, share price chart, pros and cons, peers, quarterly results, profit and loss, balance sheet, cash flows, ratios, shareholding, financial health, and ESG. Every number carries an ⓘ that shows its formula. The financial health score now lists every input, the peer median it was compared with, and how the inputs combine into the score. A **Key points** pop-up shows each company's business segments, products, plants, markets and group companies, taken from its own BRSR report.

---

## 1. "Why was this change needed?"

Investors who tried the platform gave two pieces of feedback:

1. **Too much information, in the wrong order.** Technical indicators (RSI, MACD, drawdown) sat above the company's basic results.
2. **Not transparent.** We showed a "financial health score" without saying how it was calculated or what the company was compared with.

The changes below take their structure from familiar Indian stock-research layouts. They keep ECONEX's own look and add nothing that the data cannot support.

## 2. "What changed on the page?"

| Section (anchor) | What it shows | Where the numbers come from |
|---|---|---|
| Overview (`#overview`) | Price, 9 key numbers (market cap, price, 52-week high/low, P/E, book value, dividend yield, ROCE, ROE, face value), About text, **Key points** button | Quote: Yahoo. Ratios: ours, from statements. Face value: BRSR paid-up capital ÷ shares |
| Share price (`#chart`) | Price chart with ranges, return and CAGR. Technical indicators are folded under "Technical details" | Daily price history (D1) |
| Pros & cons (`#analysis`) | Rule-based strengths and weaknesses, each with its rule | `analysis.py`, rules `pc-v1.0` |
| Peers (`#peers`) | Same-sector companies: price, P/E, market cap, dividend yield, latest quarter's profit and sales, their year-on-year change, ROCE; median row | Our statements and quarters + quotes |
| Quarterly results (`#quarters`) | ~5 quarters, same rows as the P&L | `econex_quarterly` documents |
| Profit & loss (`#pnl`) | 4 years + TTM; growth boxes (sales, profit, share price CAGR, ROE) | `tables.pl`, `ttm` |
| Balance sheet (`#balance-sheet`) | Equity capital, reserves, minority interest, borrowings, other liabilities; fixed assets, CWIP, investments, other assets | `tables.bs` |
| Cash flows (`#cash-flow`) | Operating, investing, financing, net, capex, free cash flow, CFO / EBITDA | `tables.cf` |
| Ratios (`#ratios`) | Debtor, inventory and payable days, cash conversion cycle, working-capital days, ROCE, ROE | `tables.efficiency`, `ratios` |
| Shareholding (`#shareholding`) | Insiders (≈ promoters), institutions, public & others | Yahoo major-holders snapshot |
| Financial health (`#health`) | Score **plus a full breakdown** (§4) | `financialQuality` |
| ESG (`#esg`) | Unchanged from Phase 3 | BRSR |

Removed or folded: the separate key-statistics card, the indicator glossary card and the "₹10,000 invested" table. Their content is now in the ⓘ tooltips, the growth boxes and the folded technical section.

## 3. "How are the statement rows defined?"

All definitions are in `ml-service/src/fundamentals/presentation.py`. The same text appears beside each row on the page (`frontend/src/content/statementRows.js`). Each table **adds up by construction**:

- Operating profit = Sales − Total expenses. Total expenses include depreciation.
- Other income (net) = PBT − Operating profit + Interest. This gives Operating profit + Other income − Interest = PBT exactly.
- Tax % = Tax ÷ PBT. EPS = Net profit (shareholders' share) ÷ shares outstanding.
- Banks, lenders and insurers use their own layout, because they have no "sales":
  - Interest earned and Interest paid;
  - Net interest income = Interest earned − Interest paid;
  - Net revenue;
  - Costs & provisions = Net revenue − PBT.
- Balance sheet:
  - Reserves = Equity − Equity capital.
  - Other liabilities = Total liabilities − Borrowings.
  - Fixed assets = Net PPE − CWIP + Intangibles. Yahoo's Net PPE already includes CWIP; I verified this on RELIANCE.
  - Other assets = Total − the known asset lines.
- TTM = the sum of the four latest quarters, **only if they are consecutive**. A missing quarter would understate the year.
- P/E = Market cap ÷ TTM net profit. When there is no TTM, it uses the latest full year instead. The ⓘ tooltip says which one was used.
- A row with no value in any period is hidden instead of showing a row of dashes. Per-share rows are labelled in the reporting currency (for example "EPS in USD" for INFY).

**Check against the published figures (RELIANCE FY26):** PBT ₹1,23,162 Cr, depreciation ₹57,688 Cr, net profit ₹80,775 Cr and EPS ₹59.69 all match the company's published consolidated numbers.

## 4. "How is the financial health score explained now?"

The card now has a **"How this score is calculated"** panel:

1. Each input (ROE, ROCE, operating margin, debt/equity, current ratio, interest cover, 3-year sales and profit growth, P/E, P/B) is shown with:
   - the company's value;
   - the **peer median**;
   - the peer group (the sector, or all companies when a sector has fewer than 5 with that number) and its size;
   - the **z-score**: how far the value sits above or below the peers. The sign is flipped where lower is better, so + always means "better than peers".
2. The z-scores are averaged within the four parts: Profit, Safety from debt, Growth and Price.
3. The parts are weighted 35 / 30 / 20 / 15. A part with no data is dropped and the remaining weights are rescaled.
4. FQ = Φ(weighted z) × 100, so 50 means exactly average for the peer group. The panel shows the weighted z and the final score.

Example (RELIANCE):
- Weighted result −0.51 → score 31.
- Weakest part: price. P/E 21.5 against a sector median of 7.2 gives z −1.77.

## 5. "How do pros and cons work? Is it AI?"

No. These are **fixed, published rules** (`analysis.py`, version `pc-v1.0`). Each point shows its rule, the company's value and the threshold. A language model does not write or change them. This follows the project rule that "the LLM never computes numbers".

| Rule | Pro if | Con if |
|---|---|---|
| 3-year average ROE | ≥ 18% | < 10% |
| 3-year average ROCE (non-financial firms) | ≥ 18% | < 10% |
| Debt / equity (non-financial firms) | ≤ 0.1 | > 1 |
| Interest cover | — | < 3 |
| Operating cash flow ÷ EBITDA (≥ 3 years) | ≥ 90% | < 50% |
| 3-year sales CAGR | ≥ 12% | < 5% |
| 3-year profit CAGR | ≥ 15% | < 0 |
| 3-year average dividend payout | ≥ 30% | < 15% |
| P/E ÷ sector median P/E (sector needs ≥ 3 companies) | ≤ 0.7 | ≥ 1.5 |

A company in the middle on a rule gets no line for that rule. A "con" is a point to look into, not a verdict.

## 6. "What is in Key points?"

Key points is a pop-up below About. It is read from Section A of the company's own BRSR filing (`extract_profile()` in `brsr_xbrl.py`) and shows:

- business segments and products, with their share of turnover;
- plants and offices in India and abroad;
- states and countries served, and export share;
- the group structure: counts of subsidiaries, wholly owned subsidiaries, joint ventures and associates, with a searchable list and the % held;
- partnerships (joint ventures);
- net worth and paid-up capital;
- CSR reach, listed exchanges, registered office and assurance provider.

The pop-up also states whether the report is **standalone** (the listed company only) or consolidated. RELIANCE's BRSR is standalone, so oil-to-chemicals shows as 92% of turnover, while the consolidated group has large retail and digital businesses.

Coverage: the 115 companies with a BRSR filing. For the other 31, the button is disabled and says why.

## 7. "What changed in the code?"

| Layer | Files |
|---|---|
| ML service | `fundamentals/presentation.py` (new; tables, TTM, holders), `fundamentals/analysis.py` (new; pros/cons, sector medians), `statements.py` (19 more raw fields, `extract_quarters`), `quality.py` (stores inputs, medians, weights, combined z), `pipeline.py` (quarters, tables, TTM, P/E on TTM, holders, analysis), `ingestion/yahoo.py` (quarterly frames, major holders), `esg/brsr_xbrl.py` + `esg/pipeline.py` (profile) |
| Backend | `services/company.service.js` (new): `GET /api/stocks/:symbol/overview` (30 min cache), `/profile` (24 h), `/peers` (6 h). `/financials` now also returns quarters |
| Frontend | `components/company/*` (new: KeyRatios, KeyPoints, ProsCons, PeerTable, FinancialStatements, StatementTable, Shareholding, SectionNav, InfoTip), `content/statementRows.js`, rewritten `StockDetailsPage.jsx`, `FinancialHealthCard.jsx` (score breakdown), 8 new beginner explainers |
| Docs | D3 datasheet (new fields, quarterly collection, limitations), D4 datasheet (profile) |

## 8. "How did you verify it?"

- **Tests:** pytest **80** passed (13 new); backend jest **49** passed (6 new, covering overview, profile, peers and quarters); frontend vitest **39** passed (9 new, plus the updated health-card test); `npm run build` passes.
- **Real-data run:** the fundamentals job processed 146 companies (1,607 writes, 146 scored). BRSR re-ingest: 115 of 115 stored with profiles.
- **Browser check** (headless Edge, every section captured): RELIANCE, HDFCBANK (bank layout, stale-quarter warning), INFY (USD reporter, EPS labelled in USD) and MPHASIS (no BRSR, so Key points is disabled with a reason). No console errors.
- **Spot checks:** RELIANCE figures against its annual report (§3). HDFCBANK book value ₹530 = equity ₹8.17 lakh Cr ÷ 1,539 Cr shares.

## 9. "What are the known limitations?"

- **Shareholding:** only one snapshot (insiders vs institutions). The promoter / FII / DII / public split and its quarterly history need the exchange's shareholding-pattern filings, which are not loaded. The card says this rather than guessing.
- **History depth:** Yahoo gives about 4 years and 5 quarters. Quarters now accumulate in our database with each weekly run, so history will grow over time.
- **Stale quarters:** HDFCBANK has only 2025 quarters at the provider. The page shows an "Out of date" warning.
- **Operating profit is after depreciation**, so OPM is lower than on sites that use the pre-depreciation figure. The formula is on hover.
- **USD reporters (INFY, HCLTECH):** P/E and book value are not computed, because the price is in ₹ and the results are in USD.
- **Dividend yield** comes from the provider's key statistics, not from our statements.
- **Key points** cover only the 115 companies whose BRSR files were supplied.

## 10. What comes next

Phase 4 starts when the client asks.
