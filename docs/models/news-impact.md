# Model card: News impact on prices

Module 7 · page `/news/impact` · version `m7-v1.2` · tested 2026-12-16

Written by `python -m src.mlops.cli cards` from the stored test results. Change the words in `ml-service/src/mlops/cards.py`, not here.

## What it is for

Research only. Tests whether news helps to predict the next day. It does not, so no forecast is shown anywhere.

## Data

Headlines and daily prices, June to December 2026.

Licence: GDELT (free with citation); prices Yahoo Finance.

## Test

Trained on earlier months, tested on later ones; price only against price plus news, with a correction for repeated testing.

| Job | Method | Measure | Ours | Simple method | Better is | Quality gate | Used | MLflow run |
|---|---|---|---:|---:|---|---|---|---|
| news_impact | Random forest · price + news | `results.all.accuracy` | 0.528 | 0.544 (always the same answer) | higher | not passed | no | `dfb5ff3d` |

## Limits

- About half a year of news.
- No useful difference was found; a longer history could change that.

## Code

`ml-service/src/news/impact.py`
