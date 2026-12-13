# D5 Evaluation: GitHub dataset "PhdSatyam/Phddata" for historical BRSR

*Evaluated 2026-12-13 against commit `51a6909` (pushed 16 Nov 2026). Nothing was loaded into ECONEX and no pipeline was changed. All numbers below come from scripts run on a local copy, compared with our official NSE BRSR XBRL filings (FY26, 115 companies).*

## 1. What the dataset is

- **Source:** tables extracted **automatically from annual-report PDFs** of NSE-listed companies. These are *not* the official BRSR XBRL filings.
- **Coverage:**
  - BRSR tables for 1,234 companies, FY2022-23 to FY2025-26 (4,176 company-years);
  - financial statements for 1,270 companies, FY2008-09 to FY2025-26.
- **Layout:**
  - `data/c/SYMBOL.json`: BRSR tables per year and section (A, B, P1–P9);
  - `downloads/brsr_*.csv.gz`: the same tables flattened. Each row has `symbol, fy, section, pdf_page, table_no, row_no, c1…c15, method, qc`;
  - `fin_*_wide.csv.gz`: statements in ₹ crore, with `basis` = standalone or consolidated.
- **Licence:** data CC BY 4.0, code MIT. Reuse is allowed **with attribution**.
- **Provenance:** one anonymous author, created Nov 2026, no stars or reviews, not peer reviewed.
- **Author's own quality notes:**
  - financial values were found on the PDF page in 96.7% of a sample (banks 83.5%);
  - BRSR values agree with the next report's prior-year column in 90.6% of cells (environment section 86.8%);
  - 305 scanned reports could not be read, and 432 reports had no BRSR section;
  - some rows are split, merged or shifted.

## 2. Coverage against ECONEX

| Group | In dataset | FY23 | FY24 | FY25 | FY26 | All of FY23–FY25 |
|---|---|---|---|---|---|---|
| ECONEX universe (146) | 137 | 121 | 121 | 125 | 124 | 106 |
| Our 115 with BRSR scores | 107 | 94 | 96 | 99 | 97 | **84** |

**Missing entirely:** RELIANCE, IOC, M&M, JIOFIN, ICICIGI, IDFCFIRSTB, OFSS, TORNTPHARM (plus ICICIPRULI from the wider universe). Some of these are large companies; RELIANCE in particular has no BRSR at all here.

## 3. Indicators available

Cells are kept **as printed**, with units inside the text (for example "50,48,100 kWh") or in a separate column. So every indicator needs label matching, number parsing and unit conversion.

Below: the share of our companies' reports where a matching row could be found. These are lower bounds; better label rules would find more.

| ECONEX indicator | FY23 | FY24 | FY25 | FY26 |
|---|---|---|---|---|
| Energy total (parsed to a number) | 58/94 | 54/96 | 56/99 | 62/97 |
| Scope 1 / Scope 2 (parsed to a number) | 42/94, 46/94 | 53/96, 54/96 | 57/99, 57/99 | 62/97, 62/97 |
| Water withdrawal (parsed to a number) | 53/94 | 59/96 | 63/99 | 62/97 |
| Renewable energy row | 57/94 | 67/95 | 72/98 | 75/96 |
| Waste generated row | 64/94 | 66/95 | 69/98 | 69/96 |
| Turnover row (Section A) | 67/94 | 61/95 | 73/98 | 68/96 |
| Employees row | 66/94 | 64/95 | 70/98 | 68/96 |
| LTIFR / fatalities row | 62/94 | 65/95 | 70/98 | 67/96 |
| Data breaches row | 69/94 | 69/95 | 66/98 | 65/96 |
| Women on the board row | 38/94 | 35/95 | 34/98 | 35/96 |
| Fines / turnover rate / corruption rows | 33 / 32 / 9 | 29 / 27 / 8 | 35 / 26 / 13 | 30 / 28 / 10 |

## 4. Data quality: compared with official XBRL

For the four key environment numbers, wherever both sources had a value:

| Check | Pairs | Exact match (±1%) | Unit or scale differs | Different value |
|---|---|---|---|---|
| Dataset FY26 vs our FY26 XBRL | 246 | **85%** | 9% | 6% |
| Dataset FY25 vs the previous-year column of our FY26 XBRL | 231 | **77%** (+3% within 5%) | 6% | 13% |

**Typical problems:**
- **Units not converted.** SHREECEM energy is 107,249 in the dataset (TJ) vs 107,249,000 GJ in the XBRL; DIXON's figure is off by a factor of 1,000.
- **Different value or boundary:**
  - ADANIENT water: 4.97 lakh kL in the dataset vs 95.98 lakh kL in the XBRL, which is filed on a consolidated basis;
  - LT water: 25.7 lakh kL vs 174.6 lakh kL;
  - MARUTI Scope 1/2 also differ.
  - Without the PDF we cannot tell which source is right.
- **Restatements:** the next year's report sometimes changes the prior-year figure (the author's 90.6% cross-year agreement).

**Financials:** standalone revenue matches the BRSR turnover in our FY26 filings for 50 of 100 companies, and consolidated revenue for 27 of 96. Turnover from the statements is therefore only a usable fallback if its basis matches the BRSR report.

## 5. Can it support our modules?

| Need | Verdict |
|---|---|
| Historical ESG scores (Module 3 trends) | **Partly.** Usable for environment items **after** unit normalisation and validation. Too thin for governance (board, fines, corruption) to give an honest overall score for every year. |
| ESG prediction (Module 4) | **Partly.** It gives about 84 companies with FY23–FY25 history. That is enough to prototype, but one in seven values disagrees with the official filing, so it should not be the only source for training labels. |
| Prior-year turnover (our current gap) | **Useful.** Statement revenue by basis can replace our scaled estimate once the basis is checked against the BRSR turnover. |
| Greenwashing claims (Module 5) | **Not enough.** It has tables only. Claims are mostly in narrative text: Principle 6 leadership indicators, Section B targets and annual-report sustainability pages. Hindi and Marathi text is garbled. Its `pdf_page` numbers are a useful **locator** for finding the right pages in the original PDFs. |
| Assurance level, exact XBRL tags, units as filed | **No.** These need the official XBRL. |

## 6. Recommendation: use it as a secondary source, not a replacement

1. **Keep official NSE XBRL as the primary source.**
   - Each XBRL filing also carries the previous year. So downloading **FY24 and FY25 XBRL only** (about 230 files, not 345) gives official values for **FY23 (environment and safety), FY24, FY25 and FY26**.
   - Downloading FY23 adds little: its prior year (FY22) is before BRSR became mandatory.
2. **Use Phddata to:**
   - (a) cross-check every official value and flag disagreements;
   - (b) fill FY23 items that are reported only for the current year (turnover, headcount, board), **only where its FY24 values match our FY24 XBRL for that company**;
   - (c) supply standalone or consolidated revenue for intensities;
   - (d) locate the PDF pages for greenwashing claim extraction.
3. **Anything taken from Phddata will be:**
   - stored with `source: "phddata"` and its `qc` flag, and shown as such on the page;
   - never mixed silently with official numbers;
   - cited (CC BY 4.0).
4. **Greenwashing still needs the original annual-report or BRSR PDFs** for claim text, plus human labelling.

**Effect on manual downloads:** about 230 XBRL files (FY24 + FY25) instead of 345, and FY23 comes mostly from the filings' prior-year columns. The 8 missing companies (RELIANCE and others) still need their files whatever we decide. Greenwashing PDFs are needed only for the companies we annotate, about 40–60.
