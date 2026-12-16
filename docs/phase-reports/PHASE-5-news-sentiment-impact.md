# Phase 5 Report: News Sentiment (Module 6) and News Impact (Module 7)

*Written as I would explain it to an interviewer: what was built, how it was tested, what the results really are, and what is still missing.*

> **Status (2026-12-15): built, but not complete.**
> - **Module 6 works.** Fine-tuned FinBERT reads live Indian headlines and scores 0.874 macro-F1 on headlines it never saw.
> - **Live news works**, through Marketaux's free plan.
> - **Module 7 is built and tested, but has no result.** It needs more than 3 months of company news, and collection has just started.
> - **Still open:** real feed coverage has to be measured over a few days (the first real run on 16 December worked), and Marketaux has not given written permission.

---

## 1. "What question does each module answer?"

- **Module 6:** is this headline good, bad or neutral news *for this company*?
- **Module 7:** does knowing the news help predict the next day's share move, beyond what past prices already tell us?

Module 7 may well find that news does not help. The page is built to say that plainly.

## 2. "How did you train and compare the sentiment models?"

**Data:** SEntFiN 1.0, 10,753 Indian business headlines with a human label for each company named. That gives 14,405 headline–company pairs, split 70/15/15. The split is by headline, so one headline never appears in two parts.

**Four models:** a word-list rule (VADER), logistic regression on word counts, FinBERT as published, and FinBERT trained further on Indian headlines.

The model was chosen on **validation** scores only. These are the macro-F1 scores, which count good, neutral and bad news equally:

| Model | **Indian headlines (test)** | Tweets | PhraseBank |
|---|---|---|---|
| VADER | 0.514 | 0.447 | 0.487 |
| Logistic regression | 0.800 | 0.604 | 0.580 |
| FinBERT as published | 0.681 | 0.669 | 0.963 |
| **FinBERT, fine-tuned** | **0.874** | 0.682 | 0.947 |

- **It is stable:** three training runs gave 0.877 ± 0.003.
- **The lead is not luck:** McNemar's test gives p < 0.001 against each other model.
- **It is balanced:** F1 is 0.875 for bad, 0.863 for neutral and 0.885 for good news.

**What I would point out myself:**
- On tweets, fine-tuning gained almost nothing (0.682 against 0.669). The improvement is specific to Indian headlines.
- PhraseBank is not a fair outside test for FinBERT, because the published model was trained on it.
- VADER and published FinBERT read only the headline. The other two are also told which company is meant, so part of the gap comes from that.

## 3. "Where does the live news come from?"

I compared five providers. Marketaux was the only one confirmed to have Indian company news on a free plan that answered our requests. The comparison is in the [datasheet](../datasets/D11-live-news.md).

Providers sit behind one interface, so changing provider does not touch the models or pages. GDELT is kept as a fallback and is off by default.

## 4. "Why not trust the provider's company tags?"

Because I checked them. Of nine tagged articles I read, one was really about the company, five were market round-ups and three were wrong. One was a GST guide tagged "Infosys".

ECONEX matches names itself and gives each link one of two labels:
- **About the company:** the headline names it. This is the only news that reaches FinBERT and Module 7.
- **Only mentioned:** it is in a list, a round-up or just the text. It is shown for context and never counted.

Each link stores its evidence, and the page shows it: *Linked because the headline names "HDFC Bank".*

Against human labels the matcher has **0.993 precision and 0.921 recall**. I preferred missing some news to linking wrong news. That test covers finding the company; the "about" or "mentioned" choice has no measured accuracy yet.

**How 25 requests a day cover 115 companies:** one India-wide feed is read for all of them, and every article is checked against every company. The feed is read in fixed time windows with a saved page number, so a run that stops early is continued later. In simulation this received 91% of a 74-article day, against 62% for my first version. Details are in the [datasheet](../datasets/D11-live-news.md).

## 5. "How does Module 7 avoid fooling itself?"

- **No looking ahead:** news after the 15:30 close counts for the next trading day.
- **Same model, two versions:** price only, and price plus news. The difference is what news adds.
- **Walk-forward testing:** each month is predicted using only earlier months.
- **Fair significance test:** Diebold–Mariano on daily averages, because shares on one day move together.
- **No news is not neutral news:** it has its own marker.

There is no result yet. The page says "Not tested yet" and how many headlines have been collected.

## 6. "How was it tested?"

| Suite | Result |
|---|---|
| ML service (pytest) | 190 passed |
| Backend (jest) | 84 passed |
| Frontend (vitest) | 76 passed |
| Frontend production build | OK |
| Browser, desktop and mobile, real data | no console errors or failed requests |
| Daily limit | 10 simulated days with outages, forced runs and 12 parallel writers on the real database: never above 25 |

**Problems found by using the real pages, and fixed:**
- The page said Marketaux had delivered nothing, although it had. A database filter on an undeclared field was silently ignored. It now has its own test.
- A neutral mood of −0.01 was drawn in red.
- The model table had a stray scrollbar and uneven decimals.

**Found by the pipeline tests, and fixed:** headlines about Mahindra & Mahindra and Tech Mahindra were merged as one story.

## 7. "What is missing?"

| Gap | Why | What closes it |
|---|---|---|
| Real feed coverage | The first real run worked; one run is not enough to measure coverage | A few days of normal running, then read the coverage card |
| Module 7 result | Needs more than 3 months of news | Keep collecting, or load history on a paid plan |
| 12-month history | Exists (~27,000 articles), but takes about a year on the free plan | Basic plan, $29 for a month. Not bought |
| Licence | Terms are silent on automated collection, storage and display | Written reply from Marketaux; a draft is in the datasheet |
| Complete coverage | The free plan returns at most 72 articles a day | Accepted limit, shown on the page |

Live collection runs only while the backend, Redis and the ML service are running. Time with them switched off leaves gaps.

FinBERT and PhraseBank are licensed for non-commercial use only. That suits a university project, but not a commercial product.

## 8. Where things are

- **Pages:** `/news`, `/news/impact`
- **ML service:** `ml-service/src/news/` (providers, matching, storage, sentiment, impact)
- **Backend:** `backend/src/services/news.service.js`, and the schedule in `backend/src/jobs/marketJobs.js`
- **Settings** (`ml-service/.env`): `MARKETAUX_API_TOKEN`, `NEWS_PROVIDER`, `MARKETAUX_DAILY_LIMIT`

## Update, 16 December 2026: all news, and impact by sector

The project owner asked for all available news (not only news about the scored companies), Finnhub as a source, and impact shown by sector.

| Part | What changed |
|---|---|
| News page | "All news" comes first: every article with its summary, mood, sectors and source; filters for sector, mood, region, day and words |
| News Impact page | By sector: good, neutral and bad headlines next to the sector's real share move, for the latest day, 5 or 20 trading days |
| Track record | How often mood and price agreed. Shown only after 30 clear cases |
| Finnhub | Connector built and tested with made-up replies. Waiting for a free API key |

The price-only versus price + news model test stays in the code (`python -m src.news.pipeline impact`) and still needs more than 3 months of news. It is no longer shown on the page.

Agreement between mood and price uses only days that have closed. The first version compared today's headlines with earlier prices; this was found in the browser check and fixed.
