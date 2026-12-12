# Datasheet D4: BRSR Sustainability Filings and ECONEX ESG Scores

| Field | Value |
|---|---|
| **Collections** | `esgmetrics` (reported values, one document per company per fiscal year), `esgreports` (one per source file, keyed by SHA-256), `esgscores` (per company, year and methodology version), `esgdataquality` (reliability, kept separate) |
| **Source** | Each company's BRSR (Business Responsibility and Sustainability Report) filed to the exchange in SEBI's XBRL format, taxonomy `https://www.sebi.gov.in/xbrl/2026-02-28/in-capmkt` |
| **How obtained** | Downloaded by the client in a browser from the exchange's BRSR filings page and placed in `ml-service/data/raw/brsr/` (git-ignored). ECONEX does not download or scrape BRSR. |
| **Licence** | Public regulatory disclosures. Each number keeps its file name, SHA-256, XBRL element, context and original unit. |
| **Freshness** | ANNUAL. Reporting year 2025-26 (period ends Mar 2026, or Dec 2025 for calendar-year reporters). Scores are recomputed weekly (Saturday 09:00 IST) and after each load. |
| **Coverage (load of 2026-12-12)** | 115 files → 115 of 146 universe companies, 2,066 values. 31 companies have no report loaded and are shown as such, never as zero. |
| **Boundary** | 81 standalone, 34 consolidated (stored as `reportingBoundary`, shown on the ESG card) |
| **Assurance of core figures** | 114 reasonable, 1 limited (from the filing's assurance element) |
| **Scores** | Methodology `esg-v1.1`. 115 rated in one reporting cycle (FY26). ESG min 23.7, median 49.7, max 69.7. Reliability: 107 High, 8 Medium, 0 Low. |

## Fields read (`config/brsr_xbrl_mapping.json`, all `verified`)

| Field | Rule | Canonical unit |
|---|---|---|
| revenueCr | `Turnover` (current year only) | ₹ crore |
| scope1Emissions, scope2Emissions | `TotalScope1Emissions`, `TotalScope2Emissions` | tCO2e |
| energyTotal, energyRenewable | `TotalEnergyConsumedFromRenewableAndNonRenewableSources`, `TotalEnergyConsumedFromRenewableSources` | GJ |
| waterWithdrawal | `TotalVolumeOfWaterWithdrawal` | kl |
| wasteGenerated, wasteRecovered | `TotalWasteGenerated`, `TotalWasteRecovered` | tonnes |
| employeesTotal, employeesWomen | sum of employees + workers (gender axis = all / female), including differently abled | count |
| ltifr | higher of employees' and workers' LTIFR | per million hours |
| fatalities | employees + workers | count |
| turnoverRate | permanent employees, all genders; filed as a fraction, ×100 | % |
| boardSize, womenDirectors | `TotalNumberOfBoardOfDirectors`, `NumberOfFemaleBoardOfDirectors` | count |
| finesPenalties | rows of `AmountOfFinesOrPenalties` with an amount above 0 (placeholder "None / 0" rows ignored) | count |
| dataBreaches | `NumberOfInstancesOfDataBreachesAlongWithImpact` | count |
| corruptionActions | directors + KMPs + employees + workers disciplined for bribery or corruption | count |

**Not available in BRSR:** the number of independent directors (declared in the mapping's `notAvailable`). It is not guessed.

## Company profile (Section A, general disclosures) → `esgmetrics.profile`
Read by `extract_profile()` in `src/esg/brsr_xbrl.py` for every filing and shown in the company page's **Key points** pop-up:
business activities and products with their share of turnover (NIC codes), number of plants and offices (India / abroad),
markets served (states, countries, export share), holding / subsidiary / associate / joint-venture companies with the % held,
net worth and paid-up capital (₹ crore), website, registered office, stock exchanges, CSR project count and beneficiaries,
and the assurance provider. The reporting boundary (standalone or consolidated) is shown with it, because a standalone
report's turnover shares exclude subsidiaries. Paid-up capital ÷ shares outstanding gives the face value on the overview.

## Units seen and how they are treated

| Unit tag | Files | Treatment |
|---|---|---|
| tCO2e / MtCO2e / ktCO2e | 53 / 61 / 1 | "MtCO2e" is BRSR's *metric tonnes*, read as tonnes. The evidence: as megatonnes the values are physically impossible. ktCO2e is ×1,000. |
| GJ / TJ / MJ | 98 / 10 / 5 | Converted to GJ |
| J | 2 (JSWENERGY, BAJAJHLDNG) | Rejected: impossible magnitude for these companies. The field is missing and flagged. |
| kl, t, INR, pure | all | Water, waste, turnover, ratios |

## Corrections and exclusions (nothing is silently changed)

| Rule | Companies |
|---|---|
| Turnover filed in crore under a rupee tag: read as crore **only** when the annual statements agree within 0.5–2× | 11 accepted (e.g. HINDUNILVR, ULTRACEMCO, POWERGRID). INDUSTOWER is 10× off, so statement revenue is used and flagged. INFY: our statements are in USD, so there is nothing to confirm against; its per-₹-crore items are not computed (it is still rated on the other 11 items). |
| Headcount floors: below 1 kl of water, 0.5 GJ of energy, or (mostly non-renewable) 0.05 tCO2e per employee per year: flagged and left out of the score | Water: BAJFINANCE, BAJAJFINSV, CHOLAFIN, BAJAJHLDNG (0 kl), COALINDIA, TORNTPHARM, ETERNAL. Energy and GHG: ETERNAL. |
| Universe unit outlier (robust z of the log intensity > 3.5): flagged and left out | TATASTEEL GHG (filed 64 and 5 "MtCO2e", apparently million tonnes), TORNTPHARM water |
| Reliability capped at 74 (Medium) when any item is left out | the 8 companies above |
| 18-month reporting period | SIEMENS (flagged; intensities still comparable) |

## Known issues
- No PDF reports were supplied, so the XBRL values were not spot-checked against the human-readable reports.
- Only one BRSR year is loaded. The filings' prior-year column is used only for the year-on-year check.
- Standalone and consolidated filings are mixed (as filed). Banks' BRSR turnover is gross income, which is 1.7–2.7× the revenue shown by Yahoo.
- 63 companies have at least one amount that changed more than 3× year on year. These are warnings to check, not errors.

## Prior-year records (added 2026-12-13)

Each filing's previous-year column (`previousRaw`) becomes a record for the year before, with `basis: "prior_year_column"` and assurance `none`. A real filing for that year always takes precedence. No filing reports previous-year `Turnover`: we checked all 115. So prior-year turnover = current BRSR turnover × (prior ÷ current consolidated statement revenue), and the estimate is labelled. Governance and headcount-based items are current-year only, so prior-year records never get an overall score or a rank. See [PHASE-1-3-completion](../phase-reports/PHASE-1-3-completion.md).
