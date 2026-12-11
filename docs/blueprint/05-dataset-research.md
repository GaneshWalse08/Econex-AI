# 05 — Dataset Research

**Rule:** sizes, licences and limits marked `VERIFY` are what is publicly documented as of this writing. Each will be confirmed at download time and recorded in `docs/datasets/<id>.md` along with the *measured* row count, missingness and label distribution. No dataset size will ever be reported from memory.

Status legend: **AVAILABLE** (public, downloadable), **API** (needs a key or rate-limited), **COLLECT** (we must build it), **ANNOTATE** (needs human labelling).

| ID | Dataset | Status | Source / access | Licence | Fields | Preprocessing | Used by | Limitations |
|---|---|---|---|---|---|---|---|---|
| D1 | Indian equity OHLCV (universe of ~100–150 NSE stocks) | API | `yfinance` (`TICKER.NS`), daily since listing | Yahoo ToS: personal/research use. Not for redistribution or commercial use. VERIFY | Open, High, Low, Close, Adj Close, Volume, dividends, splits | Fix split-adjustment, drop zero-volume holidays, align to the NSE trading calendar (`pandas_market_calendars` XNSE, VERIFY), detect stale rows | M1, M2, M13, M15, M17, M18 | Unofficial scraper, can break, delayed. Survivorship bias, because the universe is chosen today. |
| D2 | Indices: NIFTY 50, NIFTY 500, SENSEX, sector indices, India VIX | API | yfinance `^NSEI`, `^BSESN`, `^CRSLDX`, `^CNXIT`, `^NSEBANK`, `^INDIAVIX`… (VERIFY each) | as D1 | OHLCV | as D1 | benchmarks, regimes, betas, event study | Some sector index histories are short or missing on Yahoo |
| D3 | **BRSR ESG panel** | COLLECT | SEBI-mandated BRSR filings. NSE "Business Responsibility and Sustainability Reports" corporate filings page (XBRL + PDF). Annual reports. | Public statutory disclosures. Cite source per field. | Scope 1/2 (and 3 where given), energy (renewable / non-renewable GJ), water withdrawal/consumption, waste generated/recycled, employees by gender, safety (LTIFR, fatalities), complaints, board composition, assurance | Prefer XBRL (structured) → parser. PDF fallback via table extraction plus manual verification of a sample. Harmonize units. Intensity per ₹ crore revenue. | M3, M4, M5, M20 | Only about FY2021-22 onward (VERIFY), so a short history. Self-reported, with inconsistent units. Some fields left blank. |
| D4 | Fundamentals | API + COLLECT | yfinance `.financials`, `.balance_sheet`, `.cashflow`, `.info` for `.NS`. Annual reports for gaps. | as D1 | revenue, net income, EPS, equity, debt, current assets/liabilities, operating cash flow, capex, dividends | Ratio computation in our code (not trusting precomputed ratios), fiscal-year alignment (Indian FY ends 31 March) | M2, M10, M4 | Coverage for Indian tickers is patchy, often only 4 years, so missing ratios are flagged |
| D5 | Financial PhraseBank (Malo et al., 2014) | AVAILABLE | Hugging Face `financial_phrasebank` (VERIFY current mirror) | CC BY-NC-SA 3.0 (VERIFY) | sentence, label (pos/neg/neu), agreement subsets | Use the `sentences_allagree` / `75agree` subsets as separate evaluation conditions | M6 sentiment | English, Finnish-company news from the 2000s. Domain shift to Indian headlines. |
| D6 | FiQA-2018 Task 1 (aspect sentiment) / Twitter Financial News Sentiment (`zeroshot/twitter-financial-news-sentiment`) | AVAILABLE | HF / FiQA site | VERIFY each | text, sentiment score/label | Map continuous FiQA scores to 3 classes with documented thresholds | M6 sentiment robustness | Small (FiQA). Tweet style. |
| D7 | Environmental claims (`climatebert/environmental_claims`, Stammbach et al. 2022) | AVAILABLE | Hugging Face | VERIFY (reported as CC BY-NC-SA 4.0) | sentence, label (claim / not) | Dedupe, grouped split | M5 claim detection | Sentences from corporate reports of non-Indian firms. Binary only. |
| D8 | ClimateBERT task datasets (`climatebert/climate_specificity`, `climate_detection`, `climate_sentiment`) | AVAILABLE | Hugging Face | VERIFY | paragraph, label | — | M5 specificity, climate relevance | Paragraph level. Specificity ≠ greenwashing. |
| D9 | Climate-FEVER (Diggelmann et al. 2020) | AVAILABLE | HF `climate_fever` | VERIFY | claim, evidence sentences, SUPPORTS/REFUTES/NOT_ENOUGH_INFO | Flatten to (claim, evidence, label) pairs | M5 NLI fine-tune/eval | Public climate-science claims, not corporate claims |
| D10 | Macro / policy events | API + COLLECT | RBI press releases and monetary policy statements (rbi.org.in), RBI DBIE (repo rate, CPI), MOSPI press releases (CPI, GDP), FRED (e.g. `DFF`, `DCOILBRENTEU`), World Bank API, yfinance `INR=X`, `BZ=F` | Government open data / FRED terms (VERIFY) | date, type, value, previous value, text | Build an event calendar with exact announcement timestamps | M8, M7, M23 | Announcement *times* often need manual entry |
| D11 | News stream | API | GDELT DOC 2.0 API (free), Finnhub `/company-news` & `/news` (free tier, about 60 req/min, coverage strongest for US; VERIFY Indian coverage), publisher RSS (headline + summary + link only), NSE/BSE corporate announcements | Respect each ToS. Store full text only where permitted. | url, title, source, published_at, summary | Dedupe, language filter, entity linking | M6, M7, M21, M25 | Coverage gaps. Paywalls. Timestamps in mixed time zones, normalized to UTC. |
| D12 | **Indian greenwashing claim set** | ANNOTATE | Sentences from BRSR/sustainability reports of universe companies (D3 docs) | Our annotation, released as a research artifact if source licences allow | claim, company, year, doc, page, category, specificity, evidence span(s), verdict (supported / unsupported / contradicted / insufficient), risk label | Guidelines document. 2 annotators. 20% double-annotated. Cohen's κ reported. Adjudication. | M5 eval + calibration | Target 500–1,000 claims. Effort-heavy. Labels are *risk judgments*, not legal findings. |
| D13 | **Indian financial news labels** | ANNOTATE | Sample of D11 headlines for universe companies | Our labels | headline, sentiment, category, ESG flag, controversy type/severity | Stratified sampling. Labelling app page (admin). κ on overlap. | M6, M14, M21 eval | Target about 1,500–3,000 headlines |
| D14 | Fused news–price panel | COLLECT (derived) | D1 + D2 + D11 aggregates + D10 | derived | per (stock, date): features, targets | Strict timestamp alignment (15:30 IST cut-off) | M7 | Sparse news for mid-caps |
| D15 | User feedback | COLLECT (app) | `UserFeedback` collection | consented, internal | user, item, action, component scores | Anonymized for research | M24 | Cold start. Small in an academic deployment. |
| D16 | RAG corpus | COLLECT | BRSR/annual report PDFs, RBI documents, news where permitted, research papers (open access) | per source | chunks + metadata | Chunk 500–800 tokens, 100 overlap | M25 | Copyright: index only documents we may store |

## Data pipeline

```
Source ─► Raw (immutable, data/raw/<source>/<date>/, + _meta.json: url, fetched_at, licence, hash)
       ─► Validation (pandera schemas: types, ranges, monotonic dates, no future timestamps)
       ─► Cleaning (dedupe, corporate actions, unit harmonization)
       ─► Standardization (canonical symbols, UTC timestamps, INR crore units)
       ─► Feature engineering (shared code for training & serving)
       ─► Versioned dataset (data/processed/<dataset>/v<k>.parquet, DVC-tracked)
       ─► Training (MLflow logs dataset hash) / Batch inference (writes to Mongo)
```

Each dataset gets a datasheet (`docs/datasets/D*.md`) with: source, licence, collection method, measured record count, feature count, missingness table, label distribution, preprocessing steps and limitations. The `DataSourceMetadata` collection mirrors that information for the UI's "data provenance" popovers.

## If a suitable dataset does not exist

This is true for Indian greenwashing claims (D12) and for Indian news categories (D13). The plan has five steps.
1. Write annotation guidelines with examples per class (`docs/datasets/annotation-guidelines.md`).
2. Build an admin labelling page in the app (Phase 4).
3. Use model-assisted pre-labelling, where zero-shot suggestions are always confirmed by a human.
4. Double-annotate 20% and report Cohen's κ.
5. Freeze versions with DVC.
