# Datasheet — D1 Daily prices · D2 Quotes, profiles and key statistics

Status: **ingested and audited, 2026-12-12** (Phase 2). Blueprint reference: `docs/blueprint/05-datasets.md`, D1–D2.

## 1. What it is

| | D1: Daily OHLCV history | D2: Quotes + company profiles + key statistics |
|---|---|---|
| Provider | Yahoo Finance, via `yfinance` 1.8.0 | Yahoo Finance (chart metadata + `Ticker.info`) |
| Licence / terms | Unofficial; personal and research use. **Not licensed for commercial redistribution.** Labelled as such in every UI footer. | same |
| Coverage | 146 NSE stocks + 16 indices = 162 instruments | 146 stocks (profiles, statistics), 162 instruments (quotes) |
| Depth | Up to 10 years (`history_period = "10y"`) | Latest value only; statistics are kept one document per day (history accumulates) |
| Granularity | Daily bars | One quote per instrument per run |
| Freshness | End of day | DELAYED during the NSE session (Mon–Fri 09:15–15:30 IST) when the quote is from today, otherwise EOD. **Never LIVE.** |
| MongoDB collection | `historicalprices` (time series: timeField `date`, metaField `meta`, granularity `hours`) | `stocks` (quotes), `companies`, `financialfundamentals`, `marketsnapshots`, `datasourcemetadata` |
| Written by | `ml-service/src/ingestion/market_pipeline.py` (Python owns all writes) | same |
| Read by | Backend (read-only Mongoose models) and the ML service (`technicals`) | Backend |

Universe definition: `ml-service/config/universe.json`, version `2026.12-v1`. It holds 146 companies in 20 sectors, chosen for sector breadth across NIFTY 50/Next 50/Midcap, and 16 indices. It is a **research universe**: it is **not** the official NIFTY 500 constituent list, and the UI says "ECONEX universe" everywhere.

## 2. Measured contents (bootstrap 2026-12-11/12, Atlas database `econex`)

| Measure | Value |
|---|---|
| Instruments with history | 162 |
| Daily bars stored | 381,136 |
| Bootstrap run time | 660.6 s (full 10-year history + profiles + EOD quotes, on Atlas M0) |
| Last bar date | 2026-12-11 for 161 instruments; 2026-12-10 for ICICIPRULI (see §4) |
| Bars whose close was patched from the quote (`src: "quote"`) | 161 (one per instrument, latest session; see §3) |
| Quotes | 146 stocks + 16 indices, 0 missing; freshness EOD, quote time 2026-12-11 15:39 IST |
| Profiles / key statistics | 146 / 146 |
| Missing key statistics (of 146) | P/E 3 · ROE 4 · ROA 3 · Debt/Equity 17 · Current ratio 14 · Earnings growth 6 · Free cash flow 24 |
| Snapshot of 2026-12-11 | 85 advances / 61 declines (A/D 1.393); NIFTY 50 25,921.80 (+0.79%); SENSEX 84,623.56 (+0.93%); India VIX 14.85; NIFTY 20-day realised vol 15.95% |

## 3. Processing (what we change and why)

1. **Unadjusted OHLC + adjusted close.** We download with `auto_adjust=False`. OHLC is split-adjusted by Yahoo; `adjClose` is also dividend-adjusted. Charts use OHLC. **Returns use `adjClose`** (total return).
2. **Missing final close.** Yahoo returns the most recent daily bar with open/high/low/volume but `Close = NaN` for every ticker. If the chart-metadata quote is for that same session **and the session is over**, the quote price *is* the closing price. We fill it and mark the bar `src: "quote"`. Otherwise the bar is **dropped, never forward-filled**. When the official close later appears, the patched bar is replaced.
3. **Previous close** is computed from our stored bars, not from Yahoo's `chartPreviousClose`, which refers to the start of the chart range, not the prior session.
4. **Corporate actions.** A new split or dividend rescales past prices at the provider. The incremental job therefore records `lastSplitDate`/`lastDividendDate` per company and **rebuilds only that symbol** when a newer one appears. A monthly full rebuild is the safety net.
5. **Dividend yield** is computed by ECONEX as *indicated annual dividend per share ÷ current price*, taken from provider rupee amounts. Yahoo's `trailingAnnualDividendYield` was observed as 0.0 for RELIANCE (which paid ₹6.00 on 2026-06-05). Its `dividendYield` has switched between ratio and percent units across yfinance versions. After the fix: RELIANCE 0.47%, TCS 1.81%, HDFCBANK 1.50%, ITC 5.24%.
6. **Debt/equity** is reported by Yahoo **in percent** (RELIANCE 44.3 means 0.44×). The UI divides by 100 and labels the source.

## 4. Known quality issues (audited, not hidden)

| Issue | Evidence | Handling |
|---|---|---|
| **Unadjusted demergers** | TMPV 2025-10-14 close 395.5 after 660.8 (−40.1%), the Tata Motors demerger. VEDL 2026-04-30 271.5 after 773.6 (−64.9%), consistent with the Vedanta demerger. Yahoo does not adjust past prices for demergers. | Not "fixed", because the correct adjustment factor is not in the feed. `analytics.price_breaks` flags any single-day move of ≥35%. The stock page shows a **data-quality warning**, because returns, drawdowns and moving averages spanning the date are distorted. A proper fix needs NSE corporate-action ratios (Phase 9 backlog). |
| **Genuine large moves** (kept) | INDUSINDBK +44.7% on 2020-03-26 (COVID rebound). CANBK and PNB on 2017-10-25 (PSU bank recapitalisation rally). India VIX (volatility index, large % moves are normal). | Real moves; flagged by the same check if ever shown, with wording that says "usually", not "always". |
| **Short histories** | ICICIPRULI: Yahoo serves only 100 bars (first 2026-07-17), and its latest bar lags one session. Recent listings: WAAREEENER 526, PREMIERENE 564, IREDA 750, JIOFIN 817 bars. | Provider limitation (confirmed with `period="max"`). Period returns longer than the available history are shown as "—", not extrapolated. The technicals API needs ≥30 bars (422 otherwise). |
| **Provider-aggregated ratios** | P/E, ROE, margins etc. come from Yahoo's own aggregation and have gaps (see §2). | Shown as "Provider-aggregated", with gaps as "—". Phase 3 recomputes ratios from filings. |
| **Ticker renames** | LTIMindtree is now `LTM` and Tata Motors PV is `TMPV`. | Universe file lists the current tickers; renames are marked VERIFY in the file. |

## 5. Allowed and forbidden uses

- ✅ Descriptive market analytics, indicators, education, research prototypes.
- ✅ Model training in later phases **with chronological splits only**, and with demerger windows masked or excluded.
- ❌ Commercial redistribution of Yahoo data, claims of real-time data, or trading execution.
- ❌ Treating flagged price breaks as real returns in any backtest.

## 6. Reproduce

```bash
cd ml-service
.venv\Scripts\python -m src.ingestion.market_pipeline bootstrap    # full load (~11 min on Atlas M0)
.venv\Scripts\python -m src.ingestion.market_pipeline eod          # after-close quotes + incremental bars
```
