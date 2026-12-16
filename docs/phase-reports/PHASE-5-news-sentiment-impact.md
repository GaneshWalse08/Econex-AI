# Phase 5 Report: News Sentiment (Module 6) and News Impact (Module 7)

*Written as I would explain it to an interviewer: what was built, how it was tested, what the results really are, and what is still missing.*

> **Status (17 December 2026): built, tested and evaluated.**
> - **Module 6 works.** Fine-tuned FinBERT reads live Indian headlines and scores 0.874 macro-F1 on headlines it never saw.
> - **Live news works** through three sources: Finnhub, GDELT and Marketaux's free plan.
> - **Module 7 has a result.** On 198 days of past news, sector mood and price moved together weakly on the same day. News did **not** help to predict whether a share would rise or fall the next day.
> - **Still open:** a full day of unattended hourly collection has not been observed, and Marketaux has not given written permission. Section 7 has the full list.

---

## 1. "What question does each module answer?"

- **Module 6:** is this headline good, bad or neutral news *for this company*?
- **Module 7:** does knowing the news help predict the next day's share move, beyond what past prices already tell us?

The answer to the second question is mostly no, and the page says so plainly.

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

Three free sources, each covering a different gap. The comparison is in the [datasheet](../datasets/D11-live-news.md).

| Source | What it brings | How often |
|---|---|---|
| GDELT bulk files | Indian company headlines, live and for past months | Hourly |
| Finnhub | World business news | Hourly |
| Marketaux | India-wide feed, 25 requests a day | Every 2 hours, 07:10 to 21:10 IST |

If one source fails or has no key, the others still run.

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

- **A validation month:** the month before each test month picks the model settings. The test month is predicted once.
- **A simple guess to beat:** every model is also compared with a guess that uses no model and no news.
- **Many tests, stricter bar:** p-values are Holm-corrected for the six forecasts.
- **Rules first:** the rules were fixed before any result was seen.

### The data

| | |
|---|---|
| Source | GDELT bulk files, 1 June to 15 December 2026: all 198 days, no gaps |
| Read | 37,255 files, 87.0 million articles worldwide |
| Kept after collection | 41,084 headlines |
| Used | 25,631 headlines, giving 27,590 headline–company links, 146 companies, 454 websites |
| Mood | 13,016 neutral, 9,289 good, 5,285 bad |
| Panel | 19,048 stock-days from 8 June, 7,579 of them with news |
| Test period | 1 September to 15 December 2026: 71 trading days, 10,348 stock-days |

**A problem the data check caught.** GDELT sometimes sees an old page again weeks later. 708 repeats would have counted as fresh news. Now a link or an exact headline counts once, at its first sighting, and an article whose link carries an old date is dropped. On the six largest news sites, 0% to 0.5% of first sightings were old articles.

### Do sector mood and price move together?

| | Same direction | By chance | 95% range | Rank correlation (95% range) |
|---|---|---|---|---|
| Same day | 471 of 879 (53.6%) | 47.0% | 50.1% to 57.2% | 0.15 (0.11 to 0.20) |
| Next day | 408 of 870 (46.9%) | 47.3% | 43.2% to 50.8% | −0.02 (−0.07 to 0.02) |

There is a weak link on the same day and none on the next. Same-day movement is not prediction, because many headlines describe a move that has already happened.

Single shares show the same picture. Against the NIFTY 50, shares moved −0.63% on average on days with bad news and +0.26% on days with good news. On the next day the averages were −0.04% and −0.06%, both within chance.

### Does news improve the next-day forecast?

| Forecast | Model | Simple guess | Prices only | Prices + news | Did news help? (corrected p) |
|---|---|---|---|---|---|
| Up or down (accuracy) | Logistic | **54.4%** | 52.6% | 52.7% | No clear difference (0.71) |
| | Random forest | **54.4%** | 52.7% | 52.8% | No clear difference (1.00) |
| Return (typical error) | Ridge | 1.710% | 1.706% | 1.706% | No clear difference (1.00) |
| | Random forest | 1.710% | 1.711% | 1.709% | No clear difference (0.15) |
| Size of move (typical error) | Ridge | 1.178% | 1.165% | 1.164% | No clear difference (0.61) |
| | Random forest | 1.178% | 1.163% | 1.162% | Better with news (0.015) |

- **Direction and return: no.** No model clearly beat the simple guess. Always saying "down" was right more often than the models.
- **Size of move: a tiny gain.** Both models beat the simple guess, but past prices do nearly all of that work. News raised the explained variation from 1.69% to 1.86% in the random forest only.

**I did not trust that one positive result, so I tested it again** with a placebo. The real news gave a gain with all four random seeds (p ≤ 0.003). Thirteen versions with shuffled news gave none that was clear (p ≥ 0.14), and every one had a smaller gain. The effect therefore looks real, but two things weaken it: shuffled news reproduced about a fifth to three fifths of the gain, and no clear gain appeared on days that had news. This check was done after seeing the result, with a one-off script that is not in the repository.

**What I would tell an investor:** the news mood describes the day. It did not tell you which way a share would go tomorrow.

## 6. "How was it tested?"

| Suite | Result |
|---|---|
| ML service (pytest) | 239 passed |
| Backend (jest) | 102 passed |
| Frontend (vitest) | 91 passed |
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
| A short test period | Only 71 test days, in one market mood | Collect earlier months with the same command and run the test again |
| A full day of unattended collection | Single runs work; a whole day has not been observed | Leave the servers on for a day, then read the run log |
| "About" versus "only mentioned" | Checked by reading 170 random links (3 were wrong), not measured on labelled data | A labelled sample |
| Time of news | GDELT gives the time it first saw an article, which can be later than publication. Some same-day news may be counted a day late | A source with exact publication times |
| Some non-company stories | Court cases, sports or staff news that name a company still count | A relevance model |
| Marketaux licence | Terms are silent on automated collection, storage and display | Written reply from Marketaux; a draft is in the datasheet |
| Finnhub licence | Personal use only | Written approval before any public deployment |

Live collection runs only while the backend, Redis and the ML service are running. Time with them switched off leaves gaps.

FinBERT and PhraseBank are licensed for non-commercial use only. That suits a university project, but not a commercial product.

## 8. Where things are

- **Pages:** `/news`, `/news/impact`
- **ML service:** `ml-service/src/news/` (providers, matching, storage, sentiment, impact)
- **Backend:** `backend/src/services/news.service.js`, and the schedule in `backend/src/jobs/marketJobs.js`
- **Settings** (`ml-service/.env`): `FINNHUB_API_KEY`, `MARKETAUX_API_TOKEN`, `NEWS_PROVIDER`, `MARKETAUX_DAILY_LIMIT`. GDELT needs no key

**To repeat the impact test**, from `ml-service/`:

```
python -X utf8 -m src.news.gal collect --from 2026-06-01   # about 3 hours and 25 GB of download; resumes if interrupted
python -X utf8 -m src.news.gal build                       # cleans and scores, about 15 minutes on a laptop CPU
python -X utf8 -m src.news.pipeline impact                 # about 2 minutes
```

## Update, 16 December 2026: all news, and impact by sector

The project owner asked for all available news (not only news about the scored companies), Finnhub as a source, and impact shown by sector.

| Part | What changed |
|---|---|
| News page | "All news" comes first: every article with its summary, mood, sectors and source; filters for sector, mood, region, day and words |
| News Impact page | By sector: good, neutral and bad headlines next to the sector's real share move, for the latest day, 5 or 20 trading days |
| Track record | How often mood and price agreed. Shown only after 30 clear cases |
| Finnhub | Working since 16 December 2026, every hour |
| GDELT | Bulk files read every hour, and for past months |

The past test (section 5) is shown on the News Impact page under "Does the news mood match the prices?", closed until clicked.

Agreement between mood and price uses only days that have closed. The first version compared today's headlines with earlier prices; this was found in the browser check and fixed.
