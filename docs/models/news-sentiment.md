# Model card: News mood (FinBERT, fine-tuned)

Module 6 · page `/news` · version `m6-v1.0` · tested 2026-12-14

Written by `python -m src.mlops.cli cards` from the stored test results. Change the words in `ml-service/src/mlops/cards.py`, not here.

## What it is for

Reads a company headline and says whether it is good, neutral or bad news for that company. Not a price forecast and not a reason to buy or sell.

## Data

SEntFiN 1.0: 10,753 Indian headlines with 14,405 (headline, company) labels, split 70/15/15 by headline.

Licence: SEntFiN MIT; FinBERT base model and PhraseBank restrict commercial use.

## Test

Macro-F1 on the test headlines, never used for choosing. Second test on Twitter financial posts, which the model was not trained on.

| Job | Method | Measure | Ours | Simple method | Better is | Quality gate | Used | MLflow run |
|---|---|---|---:|---:|---|---|---|---|
| news_sentiment | FinBERT (fine-tuned on Indian headlines) | `results.test.macroF1` | 0.874 | 0.514 (word list) | higher | passed | yes | `21ef2ac0` |

Second test, text from another source (`news_sentiment`, n = 2,388): ours 0.682, simple method 0.447.

## Limits

- Weaker on other kinds of text than Indian headlines (see the second test).
- Reads the headline only, not the article.
- FinBERT was first trained on Financial PhraseBank, so its score there is not an independent test.

## Code

`ml-service/src/news/sentiment.py`
