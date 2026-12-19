# Model card: Portfolio optimizer (calmest mix)

Module 9 · page `/portfolios/new` · version `m9-v1.0` · tested 2026-12-17

Written by `python -m src.mlops.cli cards` from the stored test results. Change the words in `ml-service/src/mlops/cards.py`, not here.

## What it is for

Divides an amount over chosen companies with limits per company and sector. Shows how methods behaved in the past; never promises a return.

## Data

Daily prices of 124 to 145 companies, January 2018 to December 2026.

Licence: Yahoo Finance data for personal use.

## Test

Rebuilt every month from earlier prices only, trading costs included, compared with equal amounts.

| Job | Method | Measure | Ours | Simple method | Better is | Quality gate | Used | MLflow run |
|---|---|---|---:|---:|---|---|---|---|
| portfolio | Lowest risk | `results.all.volatility` | 0.127 | 0.176 (equal amounts) | lower | passed | yes | `b683f967` |

## Limits

- Today's companies are used for the past, so every row looks better than it was. Only differences mean something.
- The greener mix could not be tested: ESG scores exist for one year.
- Taxes are not included.

## Code

`ml-service/src/portfolio/`
