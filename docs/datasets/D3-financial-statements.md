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

## Known issues
- Provider figures can differ in basis from the annual report. Example: HDFCBANK's Yahoo equity gives an ROE of 8.9%. Verify important numbers against the annual report.
- The fiscal-year label is the calendar year in which the year ends (FY26 = year ending in 2026).
- Valuation (P/E, P/B) uses today's market cap. Do not use it for historical backtests (look-ahead).
