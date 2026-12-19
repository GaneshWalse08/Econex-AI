# Model card: Research assistant (search + rules + number check)

Module 10 · page `/assistant` · version `assistant-v1.0` · tested 2026-12-18

Written by `python -m src.mlops.cli cards` from the stored test results. Change the words in `ml-service/src/mlops/cards.py`, not here.

## What it is for

Answers questions from stored ECONEX data with sources. An outside language model may word the answer; ECONEX checks its numbers and sources first. Gives no advice.

## Data

19,202 BRSR passages of 114 companies and the stored ECONEX data.

Licence: Public BRSR filings; Gemini and Groq free plans.

## Test

54 questions kept aside for choosing the right data; 3,984 search questions; 1,247 made-up answers, right and wrong, for the checker.

| Job | Method | Measure | Ours | Simple method | Better is | Quality gate | Used | MLflow run |
|---|---|---|---:|---:|---|---|---|---|
| assistant | rules+minilm+guard | `results.search.plain` | 0.614 | 0.289 (keyword search) | higher | passed | yes | – |

## Limits

- The test questions were written by the developer, so real users may get weaker results.
- The search finds the right passage for plainly worded questions in about 6 of 10 cases.
- The checker stops almost all wrong answers, not all.

## Code

`backend/src/assistant/`
