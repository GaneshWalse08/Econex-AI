# Model card: Greenwashing analysis (three models)

Module 5 · page `/greenwashing` · version `gw-v1.0` · tested 2026-12-13

Written by `python -m src.mlops.cli cards` from the stored test results. Change the words in `ml-service/src/mlops/cards.py`, not here.

## What it is for

Finds environmental claims in BRSR text, marks vague ones for a person to review, and finds passages that may support them. Never a verdict that a company is greenwashing.

## Data

ClimateBERT environmental claims (2,647 sentences) and 620 claims for greenwashing, written and labelled by an AI model (EmeraldData); evidence search is tested on the BRSR questions of the 114 companies with text.

Licence: ClimateBERT data CC BY-NC-SA: not for commercial use.

## Test

Claims: held-out test and a different data source. Greenwashing: 5-fold cross-validation grouped by company, repeated 3 times. Search: share of questions whose right passage is in the first 5 results.

| Job | Method | Measure | Ours | Simple method | Better is | Quality gate | Used | MLflow run |
|---|---|---|---:|---:|---|---|---|---|
| claim_detection | DistilBERT (fine-tuned) | `results.test.f1` | 0.857 | 0.663 (keywords) | higher | passed | yes | `4a101761` |
| greenwashing_classification | DistilBERT (fine-tuned) | `results.crossValidation.f1` | 0.644 | 0.440 (keywords) | higher | passed | yes | `f0f3e6ca` |
| evidence_retrieval | Sentence-Transformers (meaning search) | `results.all.hit5` | 0.729 | 0.528 (keyword search) | higher | passed | yes | `ee1940c1` |

Second test, text from another source (`claim_detection`, n = 773): ours 0.342, simple method 0.576.

## Limits

- On text from a different source the claim finder misses most claims and the keyword list does better (see the second test).
- The greenwashing classifier is wrong for about one sentence in four.
- English text only.

## Code

`ml-service/src/ml/greenwashing/`
