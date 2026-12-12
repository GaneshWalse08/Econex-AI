# Datasheet D3 — Annual Financial Statements and ECONEX Ratios

| Field | Value |
|---|---|
| **Collection** | `financialfundamentals`, `source = "econex_statements"` (one document per company per fiscal year; unique on symbol + source + asOfDate = period-end date) |
| **Provider** | Yahoo Finance annual statements via `yfinance` (`income_stmt`, `balance_sheet`, `cashflow`, `info.financialCurrency`) |
| **Licence** | Unofficial; personal/research use. Not for redistribution. |
| **Basis** | Consolidated, as published on Yahoo, in the **reporting currency** (stored per document) |
| **Freshness** | ANNUAL. Refreshed weekly (Saturday 08:30 IST) to catch new annual results. |
| **Coverage (run of 2026-12-12)** | 146 / 146 companies; 585 company-years. Latest year FY26 for 143 companies, FY25 for 3 (VBL, ABB, Siemens: December year-ends). 145 companies have 4 years, 1 has 5. |
| **Reporting currency** | INR 144, USD 2 (INFY, HCLTECH). P/E and P/B are not computed for USD reporters. |
| **Financial firms** | 29 (Banking 12, Financial Services 12, Insurance 5). ROCE, D/E, current ratio, operating margin and interest cover are marked not meaningful. |
| **Financial health score** | 146 scored; min 4.1, median 49.1, max 89.8 (peer-relative, 50 = average) |
| **Missing raw fields (latest year)** | Diluted EPS for all companies (not published in these frames). Current assets/liabilities for 26 (mostly financial firms). Operating income for 25; EBIT for 18 (fallback: pretax + interest). Dividends paid for 16. |
| **Flags raised** | INFY, HCLTECH (USD reporting); TMPV (P/E < 3, one-off demerger gain); GMRAIRPORT (negative equity) |

## Fields
- `raw`: revenue, operatingIncome, ebit, pretaxIncome, interestExpense, netIncome, totalAssets, currentAssets, currentLiabilities, equity, totalDebt, cash, sharesOutstanding, operatingCashFlow, capex, freeCashFlow, dividendsPaid. `null` = not in the published statement (never filled).
- `ratios`: see the Phase 3 report §5.1 for every definition. The latest year also has `pe` and `pb`.
- `financialQuality` (latest year only): score, components, componentsMissing, used, peerGroups, methodologyVersion `fq-v1.0`, universeSize.
- `isLatest`, `fiscalYear`, `periodEnd`, `sector`, `currency`, `basis`, `notMeaningful`, `flags`, `asOf`, `note`.
- `raw` (added before Phase 4, for the company-page statements): costOfRevenue, totalExpenses, depreciation, taxProvision, interestIncome, commonStock, minorityInterest, totalLiabilities, netPPE, cwip, intangibles, investments, equityInvestments, receivables, inventory, accountsPayable, investingCashFlow, financingCashFlow, changeInCash.
- `tables` (every year): `pl` (standard or financial layout), `bs`, `cf`, `efficiency`. Definitions are in `ml-service/src/fundamentals/presentation.py` and are shown to users beside each row (`frontend/src/content/statementRows.js`). Each table adds up by construction: Other income (net) = PBT − Operating profit + Interest; Other assets = Total − Fixed assets − CWIP − Investments.
- Latest year only: `ttm` (sum of the 4 latest quarters, only if consecutive), `peTtm`, `holders` + `holdersAsOf` (Yahoo major-holders snapshot), `analysis` (pros/cons, rules `pc-v1.0`, with `peBasis` "ttm" or "fy"), and `financialQuality.inputs / weights / combinedZ` (every input with its peer median, peer group, peer count and signed z).

## Quarterly results (`source = "econex_quarterly"`)
One document per company per quarter (`symbol + source + asOfDate`), with `periodEnd`, `raw`, `pl` (same layouts as the annual P&L) and `currency`. Upserted, so quarters accumulate across runs beyond the ~5 Yahoo shows at any time.

| Item | Run of 2026-12-12 |
|---|---|
| Companies with quarters | 146 / 146 (5 quarters for 143, 6 for 2, 2 for 1) |
| TTM available | 144 / 146 (needs 4 consecutive quarters) |
| Stale quarters | HDFCBANK: only Mar 2025 and Jun 2025. The page shows an "Out of date" warning when the newest quarter is older than the latest annual period |
| Not published quarterly | Depreciation for several companies (the row is hidden when empty in every period); balance sheets only half-yearly (share count for EPS is taken from the nearest earlier balance sheet) |

## Known issues
- Provider figures can differ in basis from the annual report. Example: HDFCBANK's Yahoo equity gives an ROE of 8.9%. Verify important numbers against the annual report.
- The fiscal-year label is the calendar year in which the year ends (FY26 = year ending in 2026).
- Operating profit is **after** depreciation (Sales − Total expenses). Some Indian sites show it before depreciation, so their OPM is higher. The formula is shown on hover.
- Net PPE from Yahoo includes capital work in progress; we subtract CWIP to get fixed assets (checked on RELIANCE FY26).
- Shareholding is a single snapshot (insiders, institutions). The promoter / FII / DII / public split and its history need the exchange shareholding-pattern filings, which are not loaded.
- Yahoo shows only ~4 years and ~5 quarters; older periods are not displayed rather than estimated.
- Valuation (P/E, P/B) uses today's market cap. Do not use it for historical backtests (look-ahead).
