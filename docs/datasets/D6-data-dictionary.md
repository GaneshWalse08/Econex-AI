# ECONEX external data dictionary

Paths are relative to `ml-service/data/`. Missing values are empty cells, never 0.

## `processed/esg/phddata_esg_facts.csv`

One row per company, financial year and key field, taken from Phddata's annual-report PDF tables.

| Column | Meaning |
|---|---|
| source | phddata |
| symbol | ECONEX NSE symbol (empty when the company is not in the universe) |
| matchedBy | cin | symbol | name: how the company was matched |
| sourceSymbol | symbol as in the dataset |
| cin | Corporate Identity Number from the report's Section A |
| fiscalYear | FY23 = Apr 2022–Mar 2023 |
| field | methodology field name (energyTotal, scope1Emissions, scope2Emissions, waterWithdrawal) |
| value | value in the canonical unit; EMPTY when the unit was unknown or ambiguous (never guessed) |
| unit | canonical unit (GJ, tCO2e, kL) |
| valueAsPrinted | the cell text exactly as extracted |
| unitAsPrinted | the unit text found |
| unitStatus | ok | ambiguous | not_found |
| boundary | standalone | consolidated, from Section A, when stated in words |
| pdfPage / tableNo / rowNo | where the number is in the source PDF |
| rowLabel | row label in the table |
| sourceQc | the dataset's own QC marker |
| officialValue | our official XBRL value for the same company-year |
| officialBasis | current_year filing or prior_year_column of the next filing |
| officialBoundary | reporting boundary stated in the XBRL filing |
| validation | confirmed | close | scale_mismatch | conflict | unverifiable (see quality report) |
| ratioToOfficial | value / officialValue |
| duplicateCandidates | how many other table rows had the same label |
| duplicatesDisagree | true when a repeat row had a different number |

## `processed/financial/phddata_financials.csv`

Revenue, profit and total assets per company, year and basis (standalone / consolidated), ₹ crore.

| Column | Meaning |
|---|---|
| basis | standalone | consolidated |
| revenueFromOperationsCr | ₹ crore |
| profitForYearCr | ₹ crore |
| totalAssetsCr | ₹ crore |
| declaredUnitPl | unit the statement declared |
| sourceQcFlags | dataset QC flags |
| usable | false when the unit is unknown or the dataset flags a scale outlier / prior-column-only row |

## `processed/esg/crosscheck_fy26.csv`

FY26 values from Climate India's independent parse of the same XBRL filings vs ours.

| Column | Meaning |
|---|---|
| externalValue | value as filed (not unit-normalised) |
| externalUnitAsFiled | unit tag as filed |
| agreement | agree | agree_within_5pct | scale_mismatch | conflict | unverifiable |

## `processed/esg/external_dq_flags.csv`

TIGZIG VIGIL data-quality flags for our companies. Internal use only (no redistribution).

| Column | Meaning |
|---|---|
| issueType | e.g. unit_correction, consolidated_filing, nonsensical_value |
| severity | low | medium | high |

## `processed/greenwashing/<task>.csv`

One file per task; see label_definitions.json. Text is unchanged; labels are as published.

| Column | Meaning |
|---|---|
| task | environmental_claim_detection | green_claim_type | greenwashing_classification |
| label | normalised label (claim detection: 1/0) |
| labelAsPublished | the original label text |
| split | train/validation/test when the source defines one |
| licence | licence of the row's source |
| duplicateOf | sourceRowId of an earlier row with the same text in the same task |
| labelConflict | true when the same text carries a different label elsewhere in the task |

## `processed/company_map.csv`

Universe companies with CIN and legal name from their official BRSR XBRL filing.

| Column | Meaning |
|---|---|
| hasOfficialBrsr | true when an official XBRL filing is on disk |

## `external/reports/coverage_company_year.csv`

One row per company and FY23–FY26: what each source provides.

| Column | Meaning |
|---|---|
| keyFieldsVerified | key fields available from the official filing or a Phddata value confirmed against it |

## `external/reports/missing_data.csv`

Per year and field: official, Phddata-only and still-missing counts.
