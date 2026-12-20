# D6 Automated external-dataset pipeline

*Built and run on 2026-12-13. One command downloads, checks, cleans, maps, validates, reports, versions (DVC), tracks (MLflow) and stores (MongoDB) every external dataset. Nobody downloads files or types in data by hand.*

```bash
cd ml-service
.venv/Scripts/python -m src.datasets.cli run          # download + process + reports + DB + DVC
.venv/Scripts/python -m src.datasets.cli sources      # what is registered, licences
.venv/Scripts/python -m src.datasets.cli process --no-db --no-dvc   # offline re-processing
```

Setup, done once:
- `pip install -r requirements-data.txt` (pyarrow, MLflow and its SQLite backend).
- DVC goes in its own venv: see `requirements-dvc.txt`. DVC's pinned dependencies conflict with the service's packages, so pip could not resolve them together.

## 1. Sources: what was fetched and what was refused

| Source | Category | How it is fetched | Licence / use | Result |
|---|---|---|---|---|
| Official SEBI BRSR XBRL (115 FY26 files) | BRSR | already on disk | public filings | **primary**; reference for every check |
| PhdSatyam/Phddata | BRSR + financials | `git ls-remote` pins the commit, then raw files at that commit | CC BY 4.0 | 10 files; history + revenue by basis |
| Climate India | BRSR FY26 | plain HTTP `/downloads/` | open reuse with attribution | 6 files; independent parser check |
| TIGZIG VIGIL | BRSR FY26 | HTTP API downloads | no licence: internal research only | 3 files; data-quality flags, never shown or re-published |
| EmeraldData (geoka) | greenwashing | Hugging Face API, pinned revision | CC BY 4.0 | 620 semi-synthetic claims, written and labelled by an AI model |
| ClimateBERT environmental_claims | claim detection | Hugging Face API, pinned revision | **CC BY-NC-SA 4.0 (non-commercial)** | 2,647 sentences, train/val/test |
| Green Claims (Zenodo 5764913) | claim detection | Zenodo files API, MD5 checked | CC BY 4.0 | 773 tweets |
| Dataful BRSR collection | BRSR | — | paid "Exclusive" plan | **blocked**: needs a paid sign-in; not circumvented |
| KIT "Reading Between the Green Lines" | greenwashing | — | CC BY 4.0 | **blocked**: `radar.kit.edu/robots.txt` disallows `/radar-backend/`, the only download path. No mirror exists. |

**Alternatives for the blocked sources:**
- **Dataful:** history now comes from Phddata. FY26 is cross-checked with Climate India and TIGZIG.
- **KIT:** greenwashing labels come from EmeraldData; claim detection uses ClimateBERT and Green Claims.

The KIT downloader and its safe tar extractor stay in the code in case the site opens that path.

## 2. Pipeline steps (where each requirement is met)

| Requirement | Implementation |
|---|---|
| Discovery | `config/external_sources.json` registry, plus live listings: Hugging Face API, Zenodo files API, git commit lookup |
| Download | `src/datasets/fetch.py` |
| Extraction | gzip/zip/parquet read in place. `processors/kit.py` uses `tarfile` filter="data" plus a size cap |
| Cleaning / normalisation | `processors/phddata.py`, `units.py`: Indian digit grouping (12,55,719), footnote marks, "Nil"/"-" become missing |
| Company + FY mapping | `companies.py`: CIN → NSE symbol (plus known renames, e.g. LTIM→LTM) → exact legal name. No fuzzy matching |
| Quality validation | Each Phddata fact is compared with the official XBRL value for that company-year |
| Duplicate detection | Repeated table rows are counted and compared. Greenwashing texts are de-duplicated per task and label conflicts marked |
| Missing-data report | `external/reports/missing_data.csv`; missing values stay empty, never 0 |
| Coverage report | `external/reports/coverage_company_year.csv` (146 companies × FY23–FY26) |
| DVC | `ml-service/data/{raw,processed,external}.dvc`; every run re-versions them |
| MLflow | experiment `econex-data-ingestion` (SQLite `ml-service/mlflow.db`); a JSON run record is always written too |
| DB | new collections only: `datasetsources`, `esgexternalfacts`, `esgexternalflags` |

**Download step in detail** (`src/datasets/fetch.py`):
- robots.txt is checked per URL, with RFC 9309 longest-match rules (Zenodo's wildcard rules are handled).
- A generic user agent is sent, and crawl-delay is respected.
- Each download goes to a temporary file, is checked against Content-Length and resumed with HTTP Range if it ends short, then integrity-checked (gzip end, zip directory, parquet footer).
- A raw file is never overwritten. Identical content is reported as `unchanged`; different content gets a new version folder.

**Manifest and licences:** every attempt goes to `external/manifests/downloads.csv` (URL, UTC time, HTTP status, bytes, SHA-256, MD5, licence). Licence notes are in `external/licenses/`.

**Unit handling** (`units.py`):
- Units are read from the value cell, then the unit column, then the row label, then the "(in GJ)" sub-header, then the table header.
- Conversion uses the same factors as the ESG scoring.
- Ambiguous units are flagged and never converted: MtCO2e (metric tonnes or megatonnes) and ML (megalitres or millilitres).

**Validation verdicts:** confirmed (≤1%), close (≤5%), scale_mismatch (off by a unit factor), conflict, or unverifiable.

The scored `esgmetrics` / `esgscores` collections are **not changed**. Using an external value in a score needs a methodology decision first.

A bug was found and fixed during the build:
- **Symptom:** on a slow connection, Python's `http.client` returned a body 400 KB short without any error.
- **Fix:** the downloader now refuses any file whose size or format check fails. Two tests cover this.

## 3. Results of the first run

**Official parser verified.**
- Climate India parsed the same FY26 filings independently. All **363 of 363** comparable values agree with ours.
- 9 of them agree only after converting the unit as filed (Terajoule, Megajoule, ktCO2e).
- 42 values could not be compared because we have no FY26 filing for that company.

**Phddata ESG facts (PDF tables).**

| Count | Value |
|---|---|
| Facts for ECONEX companies | 1,142 |
| Unit known | 1,012 |
| Unit missing | 95 |
| Unit ambiguous | 35 |

Where an official value exists:

| Verdict | Facts |
|---|---|
| Confirmed or close | 377 |
| Number confirmed but unit unknown | 29 |
| Scale mismatch | 16 |
| Conflict (mostly standalone vs consolidated boundary) | 36 |

177 facts appeared in more than one table row in the same report; 162 of these repeats carried a different number. The first row is kept and the repeat is flagged.

**History coverage (the 114 companies with an official filing).**

| Year | Phddata has any key field | All 4 key fields | Verified against an official value |
|---|---|---|---|
| FY23 | 62 | 33 | 0 (no official FY23 data) |
| FY24 | 63 | 44 | 1 |
| FY25 | 71 | 41 | 112 (official prior-year column) |
| FY26 | 73 | 49 | 111 |

FY23–FY24 values from Phddata are kept as **unverifiable** and are not scored.
- Fully verified history needs the official FY24 and FY25 XBRL filings.
- Those come only from the exchanges, whose terms forbid automated download. No licensed, automatable mirror was found.
- So this is the remaining gap. It is reported, not filled.

**Financials (Phddata).**
- 4,889 company-year rows by basis (standalone or consolidated), FY10–FY26.
- 3,724 are usable: a known unit and no scale-outlier flag.

**External data-quality flags (TIGZIG).**
- 155 flags on 51 of our companies: unit corrections, consolidated filings, implausible values.
- These are kept for internal review only.

**Greenwashing data.** Three tasks, never merged:

| Task | Rows | Labels |
|---|---|---|
| environmental_claim_detection | 3,420 | 1/0 (ClimateBERT 665/1,982; Green Claims 267/506) |
| green_claim_type | 773 | explicit 148 / implicit 119 / not green 506 |
| greenwashing_classification | 620 | greenwashing 225 / not 395 (EmeraldData) |

An environmental claim is **not** a greenwashing label. Only the last task trains the greenwashing classifier. No duplicate texts or label conflicts were found.

## 4. Where things are

| What | Path (under `ml-service/data/`, DVC-tracked) |
|---|---|
| Raw files, versioned | `raw/<category>/<source>/<version>/` |
| Cleaned ESG facts, cross-checks, flags | `processed/esg/` |
| Financials by basis | `processed/financial/phddata_financials.csv` |
| Greenwashing tasks + label definitions | `processed/greenwashing/` |
| Company map (symbol, CIN, name) | `processed/company_map.csv` |
| Source manifest, download log | `external/manifests/sources.json`, `downloads.csv` |
| Coverage, missing data, quality report | `external/reports/` |
| Data dictionary | `external/metadata/data_dictionary.md` (copy: `docs/datasets/D6-data-dictionary.md`) |

## 5. Interview notes (short answers)

**Why a registry file?**
Adding a source is a config change, not new code. The licence and access result sit next to the URL, so nobody downloads data they may not use.

**Why not scrape NSE for FY24/FY25 filings?**
NSE's Terms of Use forbid it. The project records that limit instead of working around it.

**How do you know the parser is right?**
A second, independent parser of the same filings agrees on 363/363 values. The 9 unit differences are exact unit factors.

**What stops bad data getting into scores?**
External facts live in separate collections with a verdict. Missing or ambiguous units are never converted, and nothing is filled with zero.

**What is versioned?**
Raw files are kept by version folder and SHA-256, and the whole data tree is tracked with DVC. Each run is logged in MLflow with its counts.
