# Phase 4 Report: ESG Prediction (Module 4) and Greenwashing Analysis (Module 5)

*Written as I would explain it to an interviewer: what was built, how each model was tested, what the results really are (including the negative ones), and what is still missing.*

> **Status: Done (2026-12-13).**
> - **Module 4** compares linear regression, random forest and XGBoost against two simple rules, for seven ESG figures.
>   - Only **energy use** is predicted clearly better than the simple rules.
>   - Emissions and water fall back to the sector's typical value, shown as a "rough guide".
>   - The ESG scores themselves (overall, E, S, G) are **not predictable** from financial data, and the page says so.
> - **Module 5** finds environmental claims in 114 companies' BRSR reports and does three things with each claim:
>   - checks how specific it is;
>   - compares the direction it describes with the company's own reported figures;
>   - shows related passages from the same report.
> - Module 5 is built on three model comparisons:
>   - claim detection: keyword / TF-IDF + logistic regression / TF-IDF + SVM / DistilBERT;
>   - greenwashing-style wording: the same four models;
>   - evidence search: BM25 / Sentence-Transformers / a hybrid of the two.

---

## 1. "What question does Module 4 answer, and why that one?"

The spec asks for ESG prediction with linear regression, random forest and XGBoost. There were two possible readings:

1. **Forecast next year's ESG score from past scores.** This is not possible honestly: ECONEX has one or two BRSR years per company, not a time series.
2. **Estimate a company's ESG figures from data that every listed company has**: financial statements, market data and sector. This is useful because 31 of the 146 companies in the universe have no BRSR filing in ECONEX.

I built (2). The question is: *given only a company's accounts, can we tell how big its environmental footprint is, or how good its ESG score is?*

**Targets (7):** ESG score, E, S, G (0–100), and three physical footprints:
- Scope 1+2 emissions (tCO2e),
- total energy (GJ),
- water withdrawal (kL).

The footprints are modelled on the log10 scale, because they range from thousands to tens of crores.

**Inputs (19 numeric + sector):**
- **Size:** log revenue, log assets, log market cap.
- **Profitability:** ROE, operating margin, net margin.
- **Balance sheet:** debt/equity, current ratio, fixed-asset share, capex intensity.
- **Growth:** revenue growth, 3-year revenue CAGR.
- **Valuation and payout:** P/B, dividend payout.
- **Ownership:** institutions %, insiders %.
- **Market (1 year to the fiscal-year end):** volatility, beta, return.

Footprint models use only the five "physical" inputs: size, fixed-asset share and capex intensity. I decided this in advance, on the reasoning that a plant's energy use depends on its plants and machinery, not its P/E. It raised energy R² from 0.61 to 0.67.

## 2. "How did you make the comparison fair?"

- **Two baselines, not one.**
  - **Overall median** gives every company the same number.
  - **Sector median** gives each company the typical value of its sector.
  - A learned model is used only if it beats **both**.
  - Why both: our ESG scores are already sector-relative, so the sector median is a *weak* baseline for scores (negative R²). Beating it alone proves nothing.
- **Repeated cross-validation:** 5-fold × 5 repeats, the same splits for every model.
- **Tuning inside the training fold:** the hyper-parameters (ridge alpha, tree depth and leaf size, number of boosting rounds) are tuned by an inner 3-fold grid search on the training part only, so the test fold never influences tuning.
- **Pre-processing learned inside the fold:** winsorising at the 2nd/98th percentile, median imputation with missing-value indicators, scaling (linear model only), and one-hot sector.
- **Decision rule, fixed before looking at the results:** the best learned model (lowest MAE) "beats" a baseline if **both** of these hold:
  - a one-sided Wilcoxon signed-rank test on per-company errors gives **p < 0.05**;
  - its MAE is lower in **at least 4 of the 5 repeats**.
- **What is used:**
  - If the model beats both baselines, the model is used.
  - Otherwise the better baseline is used.
  - If the better baseline is the overall median, nothing company-specific is shown.
- **Ranges:** the 80% interval half-width is the 80th percentile of the absolute out-of-fold errors. It is shown as a likely range, never as a guarantee.
- **Tracking:** every run is logged to MLflow (experiment `econex-m4-esg-prediction`), plus `modelevaluations` in MongoDB and `artifacts/registry.json`.

## 3. "What were the results?"

MAE is the mean over 5 repeats. Footprint MAE is in log10 units: 0.30 ≈ off by ×2.

| Figure | n | Overall median | Sector median | Linear (ridge) | Random forest | XGBoost | Result |
|---|---|---|---|---|---|---|---|
| ESG score | 115 | **7.99** | 8.66 | 8.21 | 7.87 (p = 0.20 vs overall) | 8.12 | **Not predictable** |
| E | 115 | 14.95 | 15.22 | 14.76 | 14.29 | 14.15 (p = 0.077) | **Not predictable** |
| S | 115 | **12.14** | 12.79 | 12.55 | 12.62 | 12.97 | **Not predictable** |
| G | 115 | **10.51** | 12.04 | 11.33 | 11.22 | 11.62 | **Not predictable** |
| Emissions | 115 | 0.992 | **0.699** | 0.701 (R² 0.41) | 0.751 | 0.774 | Rough guide (sector median) |
| Energy | 113 | 0.927 | 0.605 | **0.516 (R² 0.67, ρ 0.84)** | 0.608 | 0.593 | **Usable: linear** (p = 0.009 vs sector, 5/5 repeats) |
| Water | 111 | 0.903 | **0.710** | 0.734 (R² 0.28) | 0.753 | 0.773 | Rough guide (sector median) |

**How I read this:**
- **ESG scores are not predictable from financials.** The best R² is about 0. That is a finding, not a failure: how responsibly a company is run is not visible in its accounts. The page states it plainly and shows **no** company-specific score estimate.
- **Footprints are largely a matter of size and sector.** All learned models beat the overall median by a wide margin (p < 0.005). For emissions and water, they could not beat the sector's typical value.
- **Energy is the one figure where a model adds information beyond the sector.** The linear model wins; the trees lose to it. With about 113 companies, a regularised linear model on the right inputs is hard to beat.
- **What drives it** (permutation importance, energy): fixed assets ÷ total assets (+0.44 MAE when scrambled), then sector (+0.29), then revenue (+0.08).
- **Check on held-out companies (energy):** 52 of 113 out-of-fold guesses were within ×2 of the reported value.

**What the page shows:**
- Estimates for **36 companies**: 31 with no BRSR filing in ECONEX, and 5 whose filing leaves a footprint out.
- Each estimate comes with an 80% range, its method, and what moved it. For a linear model, this is each input's contribution, shown as a factor.
- Estimates are **never** mixed into ESG scores or rankings.

## 4. "What does Module 5 do?"

The greenwashing analyzer, in five steps:

1. **Corpus.** The narrative text blocks of 114 companies' BRSR XBRL filings, current year only and de-duplicated, split into 20,457 passages of up to about 90 words.
2. **Claim detection.** Which sentences are environmental claims? A model is chosen from four candidates.
3. **Specificity (rules, fully transparent).** Does the claim contain a number with a unit, a target year, a baseline ("versus FY22"), or assurance (assured, verified, SBTi, ISO 14001…)? A claim with none of them is called *vague*.
4. **Claim vs the company's own data (rules).**
   - If the sentence reports an **achieved** change (it *reduced* emissions, energy, water or waste, or *increased* renewables or recycling), its direction is compared with the same filing's current-year and previous-year figures. Aims, practices and general statements ("can reduce", "committed to reducing", "trees reduce run-off") are not checked as results: hedging words switch the check off.
   - Each check gets one of seven verdicts: figures agree / agrees per rupee of revenue (total rose less than revenue) / figures moved the other way / barely changed / aim or practice, not a result / context only (no direction claimed) / no data.
5. **Evidence.** The three most related passages from the **same** report, found by the selected retriever.

**Two further pieces:**
- A **greenwashing-wording model**, trained on EmeraldData, is a second opinion only.
- **Review priority** is a transparent count:
  - 3 points if the figures moved the other way;
  - 1 point if the claim is vague;
  - 1 point if the wording model flags it.
  - A claim is marked **to review at 2 points or more**. One weak signal on its own (vague wording, or the wording model) is not enough: about 80% of report claims are vague, so "vague" alone would flag almost everything.

**ECONEX never says a company is greenwashing.** The page says "signals to review, not a verdict", and every flag lists its reasons.

## 5. "How were the Module 5 models tested?"

### 5.1 Evidence retrieval: BM25 vs Sentence-Transformers vs hybrid

- **The test.** For each company and each of 20 BRSR questions (emissions, energy, water, waste, safety, complaints, CSR…), I ask the question in two wordings: a plain-English question and a keyword query. The relevant passages are the ones the company filed *under that question's XBRL element*, which gives an automatic, unbiased relevance label.
- **Scale.** 114 companies, 20,457 passages, 4,134 queries (after skipping questions a company did not answer).

| Retriever | nDCG@10 | Hit@1 | Hit@5 | MRR@10 |
|---|---|---|---|---|
| BM25 (rank-bm25, stop-words removed) | 0.363 | 31.3% | 52.8% | 0.405 |
| **Sentence-Transformers (all-MiniLM-L6-v2)** | **0.523** | **40.7%** | **72.9%** | **0.541** |
| Hybrid (reciprocal-rank fusion, k = 60) | 0.432 | 36.4% | 60.8% | 0.469 |

- **Significance.** Wilcoxon signed-rank on per-query nDCG@10: every pair differs with p < 1e-80. **Sentence-Transformers is selected.**
- **Why the hybrid lost.** Fusing with a much weaker ranker pulls good semantic results down. A weighted fusion might help; I did not tune one on the test queries.

### 5.2 Environmental-claim detection

**Data:** ClimateBERT *environmental_claims* (sentences from annual reports, labelled claim / not claim).
- Splits: train 2,117, validation 265, test 265.
- Out-of-domain test: the Green Claims tweets (773), never used for training or for choosing a model.

**Models:**
- keyword rules (baseline);
- TF-IDF + logistic regression;
- TF-IDF + linear SVM (probabilities calibrated with a sigmoid);
- DistilBERT fine-tuned for 3 epochs, 3 seeds, with the best epoch per seed chosen on validation.

C for the TF-IDF models was tuned on the validation split. **The model was chosen on validation F1, before looking at the test results.**

| Model | Validation F1 | **Test F1** | Precision | Recall | PR-AUC | Tweets F1 (out-of-domain) |
|---|---|---|---|---|---|---|
| Keyword rules | 0.645 | 0.663 | 0.508 | 0.955 | 0.497 | **0.576** |
| TF-IDF + logistic regression (C = 3) | 0.707 | 0.732 | 0.651 | 0.836 | 0.829 | 0.347 |
| TF-IDF + linear SVM (C = 1) | 0.697 | 0.756 | 0.750 | 0.761 | 0.832 | 0.319 |
| **DistilBERT (mean of 3 seeds)** | **0.839** | **0.857 ± 0.006** | 0.800 | 0.925 | 0.888 | 0.342 ± 0.088 |

- **Selected:** DistilBERT.
- **Significance:** an exact McNemar test against the best TF-IDF model on validation (logistic regression), on the test split, gives **p = 0.0009**. The gain is not luck.
- **Honest negative:** on tweets, every trained model falls apart and the keyword rule wins.
  - The models learned what a claim looks like *in annual-report language*, not in general.
  - That suits ECONEX, which analyses BRSR reports, but it means the claim detector should not be used on social media or advertising text without new training data.
  - The "check a claim" box says that pasted text is read as report-style text.

### 5.3 Greenwashing-style wording

**Data:** EmeraldData: 620 environmental claims from 28 companies, 225 of them labelled as greenwashing. The claims are semi-synthetic: an AI model wrote and labelled them from real company reports and news articles (see the [dataset page](https://huggingface.co/datasets/geoka/EmeraldData)). *Corrected on 2026-12-20: this report first said that researchers had labelled them.*

**Method:**
- 5-fold cross-validation **grouped by company**, so no company appears in both training and test, repeated 3 times.
- C for the TF-IDF models is tuned inside each training fold.
- DistilBERT: 4 epochs per fold.

| Model | **F1 (cross-validated)** | Precision | Recall | Accuracy | PR-AUC |
|---|---|---|---|---|---|
| Keyword rules (vague green words, no number) | 0.440 | 0.616 | 0.342 | 0.684 | 0.450 |
| TF-IDF + logistic regression | 0.614 ± 0.006 | 0.581 | 0.650 | 0.703 | 0.641 |
| TF-IDF + linear SVM | 0.588 ± 0.000 | 0.619 | 0.560 | 0.715 | 0.652 |
| **DistilBERT** | **0.644 ± 0.017** | 0.638 | 0.652 | 0.739 | 0.678 |

- **Selected:** DistilBERT.
- **Significance:** McNemar against logistic regression (repeat-1 out-of-fold predictions) gives **p = 0.013**.
- **How I read it:** this is a much harder task than claim detection, and F1 0.64 means the model is often wrong.
  - It is therefore shown only as a **second opinion**: it adds 1 point to the review priority and is never the basis of a verdict.
  - Its labels come from an AI model and news-style claims, not from human experts or BRSR sentences. The F1 shows agreement with those labels.
- **Spot check of the saved model:** "Our products are eco-friendly and good for the planet" scores 0.96; "We cut Scope 1 emissions by 18% versus FY22, verified by a third party" scores 0.03.

## 6. "What did the analyzer find?"

**Run over every company with a BRSR filing.** 115 companies have ESG figures and 114 have narrative text. VBL has FY25 figures but no text filing in ECONEX, so nothing could be scanned.

| | Count |
|---|---|
| Environment-related sentences scanned | 10,820 |
| Read as environmental claims (claim model ≥ 0.5) | 5,563 |
| Specific (number, target year, baseline or assurance) | 1,099 (20%) |
| Vague | 4,464 (80%) |
| Flagged by the wording model (≥ 0.5) | 2,209 (40%) |
| **Marked "to review"** (priority ≥ 2) | **1,898 (34%)** |

**Claim-vs-data checks**

| Verdict | Count |
|---|---|
| Figures agree | 132 |
| Agrees per rupee of revenue | 45 |
| **Figures moved the other way** | **48**, across 26 companies (most: AMBUJACEM 8, JSWSTEEL 4, BAJAJ-AUTO 3, ADANIGREEN 3) |
| Barely changed | 57 |
| Aim or practice, not a result | 2,193 |
| Context only (no direction claimed) | 2,327 |
| No usable figures | 115 |

**What I fixed after reading the first full run.** I did not accept the first output as it was. Three rounds of fixes followed, each re-run over all companies:

1. **"To review" fired on 88% of claims (4,876 of 5,563)**, because "vague" alone was enough and 80% of report claims are vague. A flag on almost everything is not a signal. It now needs 2 points.
2. **621 "moved the other way" checks, mostly false.**
   - Aims and general statements were treated as results: "committed to reducing our carbon footprint", "trees reduce storm-water run-off", "recycling can reduce material costs".
   - Now only an achieved change is checked, and hedges ("can", "committed", "aim", "expected to"…) switch the check off. The count went from 621 to 51.
   - Then, two further fixes:
     - shares above 100% are now treated as unusable (TATAPOWER reported 112% of its waste recovered: stock from earlier years);
     - "expected to" became a hedge.
   - Result: 48.
3. **"Compared with FY22" was tagged as a target year.** A past year after "by" or "compared with" is a baseline. Target years are now deadlines ("by 2030", "until FY35") or years from 2030 on.

Each fix has a unit test.

**Evidence.** All 5,008 stored claims (up to 60 per company, most worth reviewing first) have three related passages from the same report.

## 7. "Where is it in the product?"

**Pages**
- **`/esg/prediction`**:
  - verdict cards (usable / rough guide / not predictable);
  - a model table per figure, with typical error, R², share within ×2 or 10 points, and the significance against both baselines;
  - an importance chart;
  - an estimates table with ranges and drivers;
  - a held-out check table.
- **`/greenwashing`**:
  - a "check a claim" box, which runs live through the ML service;
  - a company table, sorted by figures that moved the other way;
  - company claim cards with signals, data checks and evidence passages;
  - model test tables.

**APIs**
- `GET /api/esg/prediction`, `GET /api/esg/prediction/estimates`, `GET /api/esg/prediction/company/:symbol`
- `GET /api/greenwashing`, `GET /api/greenwashing/company/:symbol`
- `POST /api/greenwashing/check`: rate-limited to 20 per minute; proxies to `POST /ml/greenwashing/check` with the internal key.

**Beginner help**
- Page guides, 9 card explainers and 24 new glossary terms: MAE, R², baseline, cross-validation, p-value, Wilcoxon, McNemar, F1, precision, recall, nDCG, TF-IDF, BM25, semantic search, DistilBERT, likely range, log scale, environmental claim, greenwashing, specific claim, and others.

**Reproducing it**
- `python -m src.ml.esg_prediction train`
- `python -m src.ml.greenwashing.train all`
- `python -m src.ml.greenwashing.analyzer run`
- MLflow experiments: `econex-m4-esg-prediction` and `econex-m5-*`.

## 8. "How was it verified?"

- **pytest: 129 passed**, including 21 new Phase 4 tests:
  - specificity signals, including a baseline year not counting as a target year;
  - every data-check verdict, including "per rupee of revenue", aims not checked as results, and shares above 100% treated as unusable;
  - review priority;
  - nDCG / MRR / RRF;
  - McNemar;
  - the "must beat both baselines in ≥ 4/5 repeats" rule;
  - the winsorising limits learned on the training fold only;
  - the baselines;
  - API validation, auth and the 503 when models are missing.
- **jest:** 66 passed (8 new).
- **vitest:** 63 passed (10 new).
- **Production build:** OK.
- **Browser:** both pages checked in headless Edge with a probe account (since deleted), with no console errors.

## 9. "What are the limits?"

- **Small samples.** 111–115 companies for Module 4. The confidence ranges are honest about this: they are wide.
- **One BRSR year** of text per company. The claim-vs-data checks compare two years from the same filing, not a long trend.
- **Training data for the wording model.**
  - The claim and wording models learned from research datasets: ClimateBERT (annual-report sentences), Green Claims tweets and EmeraldData (news-style claims).
  - Report sentences differ from news, so the wording model is shown only as a second opinion.
- **Licences.**
  - ClimateBERT data is CC BY-NC-SA: non-commercial only.
  - EmeraldData and Green Claims are research datasets.
  - A commercial deployment would need its own labelled data.
- **The claim-vs-data rules are simple on purpose, and they have known blind spots:**
  - A sentence gets one direction, applied to every topic it mentions. "Resulted in reduced emissions, energy savings and better water conservation" is checked as "reduced" for all three.
  - Topics are found by keywords, so "increased recycling of water" lands on the waste-recycling figure.
  - Totals that rise because of an acquisition or a wider reporting boundary are not separated out.
  - A sentence about one plant or project is compared with the company total. The note on every "moved the other way" check says so.
- **CPU only.** DistilBERT was fine-tuned on a CPU (about 3.5 min per epoch on about 2,100 sentences). The live check takes a few seconds per request.
