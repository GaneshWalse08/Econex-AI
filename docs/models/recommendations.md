# Model card: Recommendations (hybrid rules + similarity)

Module 8 · page `/recommendations` · version `m8-v1.0` · tested 2026-12-16

Written by `python -m src.mlops.cli cards` from the stored test results. Change the words in `ml-service/src/mlops/cards.py`, not here.

## What it is for

Lists companies that match an investor profile and never break its limits. Not a forecast of which share will do well.

## Data

146 companies; 500 made-up investor profiles.

Licence: Yahoo Finance data for personal use; public BRSR filings.

## Test

Fit with the profile (0 to 100) and how often a limit is broken, against simply listing the biggest companies.

| Job | Method | Measure | Ours | Simple method | Better is | Quality gate | Used | MLflow run |
|---|---|---|---:|---:|---|---|---|---|
| recommendation | Hybrid | `results.fit` | 69.916 | 56.566 (biggest companies) | higher | passed | yes | `854c14d0` |

## Limits

- No real investors were tested.
- Fit uses the same weights as the method: it shows that the profile is followed, not that the investment is good.

## Code

`ml-service/src/reco/`
