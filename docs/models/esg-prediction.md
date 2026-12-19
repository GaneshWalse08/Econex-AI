# Model card: ESG prediction (7 targets)

Module 4 · page `/esg/prediction` · version `esgpred-v1.1` · tested 2026-12-13

Written by `python -m src.mlops.cli cards` from the stored test results. Change the words in `ml-service/src/mlops/cards.py`, not here.

## What it is for

Estimates for companies without a BRSR filing, from financial data. Only energy use is estimated; the other targets did no better than a simple method and are not shown as estimates.

## Data

115 companies with an official FY26 filing. Financial, market and sector inputs only: no BRSR number is an input.

Licence: Public BRSR filings; Yahoo Finance data for personal use.

## Test

5-fold cross-validation repeated 5 times, settings tuned inside each training fold. A model must beat both simple methods (overall median, sector median) in a paired test.

| Job | Method | Measure | Ours | Simple method | Better is | Quality gate | Used | MLflow run |
|---|---|---|---:|---:|---|---|---|---|
| energy | Linear regression (ridge) | `mae` | 0.516 | 0.605 (Sector median (baseline)) | lower | passed | yes | `b4c1938e` |
| emissions | Linear regression (ridge) | `mae` | 0.701 | 0.699 (Sector median (baseline)) | lower | not passed | no | `023521a2` |
| water | Linear regression (ridge) | `mae` | 0.734 | 0.710 (Sector median (baseline)) | lower | not passed | no | `b6d305a7` |
| esg_score | Random forest | `mae` | 7.873 | 7.990 (Overall median (baseline)) | lower | not passed | no | `b3dc958e` |
| esg_e | XGBoost | `mae` | 14.145 | 14.948 (Overall median (baseline)) | lower | not passed | no | `d5e15d69` |
| esg_s | Linear regression (ridge) | `mae` | 12.554 | 12.144 (Overall median (baseline)) | lower | not passed | no | `3c81ed6b` |
| esg_g | Random forest | `mae` | 11.218 | 10.511 (Overall median (baseline)) | lower | not passed | no | `1de1d59b` |

## Limits

- 115 companies is a small number to learn from.
- An energy estimate is typically about 3 times too high or too low: it shows the size, not the amount.
- Always labelled an estimate, with its 80% range.

## Code

`ml-service/src/ml/esg_prediction.py`
