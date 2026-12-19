# Phase 9 Report: Model Evaluation, Basic MLOps and Testing

*Written as I would explain it to an interviewer: what was built, how it was tested, what the results really are, and what is still missing.*

> **Status (2026-12-19): built and tested.**
> - New page **Model Evaluation** (`/models`): each model next to a simple way of doing the same job.
> - All 8 models and methods in use beat their simple method. 7 others did not, and are not used.
> - A daily check looks at the models, their files and their data.
> - Logging out now really ends a login. Known security holes in the Python web framework are closed.

---

## 1. "What question does this phase answer?"

*"Why should I believe your AI?"* A model can sound clever and still be useless. So each one is compared with something simple, on data it had not seen.

| Job | Measure | ECONEX | Simple way |
|---|---|---:|---:|
| News mood | Macro-F1 | 0.87 | 0.51 (counting words) |
| Finding environmental claims | F1 | 0.86 | 0.66 (keywords) |
| Marking vague claims | F1 | 0.64 | 0.44 (keywords) |
| Finding proof in a report | right passage in the first 5 | 73% | 53% (keyword search) |
| Estimating energy use | usual error, lower is better | 3.3 times | 4.0 times (sector median) |
| Matching companies to a person | match with the answers | 70 of 100 | 57 of 100 (biggest companies) |
| Calmer portfolio | swing in a year, lower is better | 12.7% | 17.6% (equal amounts) |
| Assistant's search | right passage in the first 5, plain questions | 61% | 29% (keyword search) |

**Tested, not used:** ESG score, its three parts, greenhouse gases, water, and predicting prices from news.

## 2. "Where are the models weak?"

- **Environmental claims:** on text from another source the model scored 0.34 and the keyword list 0.58. This is shown on the card, not hidden under the details.
- **Vague claims:** about 1 in 4 test sentences was judged wrongly.
- **Calmer portfolio:** the smaller swings are clear (p < 0.001). A better return for the risk is not proven (p = 0.21 after correction).
- **Energy:** see section 4.

## 3. "What is the quality gate?"

A rule in the code (`ml-service/src/mlops/gate.py`): a model counts as fit for use only if it beat the simple method in its stored test. No stored test is not a pass. A training run that fails can no longer register its model as "production".

My first version of the portfolio rule tested the wrong claim (return for the risk) and failed it. The mix promises smaller swings, so the rule now tests the swings, and the page says that the return is not proven.

## 4. "What is drift, and did you find any?"

Drift means that today's data differs from the test data. Two standard measures are used: PSI (with the part expected by pure chance taken off) and a significance test (Kolmogorov-Smirnov or chi-square). A difference counts only if both agree. Otherwise the page says "Not sure".

| Found | Then | Now | What it means for the answers |
|---|---|---|---|
| Headlines are longer | 10 words | 13.5 words | On the 179 test headlines that long the model was right for 85%, against 88% on shorter ones |
| Companies whose energy is estimated are smaller than those learned from | ₹1.27 lakh crore market value | ₹41,679 crore | Only 1 tested company was as small as a typical one. For the smallest third of the tested ones the usual error was 2.3 times, against 3.7 for the larger ones |

Both differences are lasting, so they are shown as limits, not as a daily alarm.

**What this cannot do:** count today's mistakes. For that, people would have to label today's news, and companies would have to publish their figures.

## 5. "How does the daily check work?"

It runs at 19:15 IST through the same job system as the price updates. If the backend was off, it runs when the last check is more than 26 hours old. It answers four questions and stores one document per day for 90 days (`modelchecks`):

1. Did every used model pass its gate?
2. Are the model files still the tested ones? (SHA-256 of 32 files)
3. Does the data still look like the test data?
4. Are prices, news, accounts and ESG data recent?

If one part cannot run, the page says so and the others still run.

## 6. "Can a result be traced back?"

- **MLflow** records every training run: settings, data and results. The page shows the first 8 characters of the run number.
- **DVC** versions the data. Data downloaded since Phase 4 had never been versioned; now it is. The trained models are versioned for the first time.
- **Git** holds `ml-service/config/model_versions.json`, the fingerprint of every model file.
- **Model cards** (`docs/models/`, 7 files) say what each model is for, its data, test and limits. The numbers come from the stored tests.

```bash
cd ml-service
python -m src.mlops.cli check       # the daily check, by hand
python -m src.mlops.cli version     # after training: version data and models
python -m src.mlops.cli reference   # after training: record the test data's shape
python -m src.mlops.cli cards       # rewrite the model cards
python -m src.mlops.cli runs        # list the MLflow runs
```

## 7. "What changed for security?"

- **Sessions can be ended.** Before, a copied cookie worked for up to a day after logout. Now every request checks that the login still exists.
- **Log out on all devices** is a button in Settings.
- **Password guessing** is limited per account (10 wrong tries in 15 minutes) as well as per address.
- **Every route is tested.** The test reads the route list itself, so a new page that forgets the login check fails the test.
- **Updates:** FastAPI 0.115 to 0.168 and Starlette 0.46 to 1.11. The old Starlette had holes rated "high", in features ECONEX does not use.

Phase 1 planned "refresh-token rotation" here. Checking the session on every request ends a login immediately and is simpler, so rotation was not built.

## 8. "How was it tested?"

| Suite | Tests | Result |
|---|---:|---|
| ML service | 294 (24 new) | all passed |
| Backend | 190 (15 new) | all passed |
| Frontend | 154 (14 new) | all passed, build fine |

- **Browser:** the new page, Settings and System status with real data; the new page also at phone width. No console errors, no failed requests, no sideways scrolling. A copied cookie was refused after logout.
- **Assistant:** tested again because it learned new words. It did not get worse: 52 of 54 on the kept-aside questions (48 in the first, unseen run).
- **GitHub checks (CI):** the Python job could not install the CPU build of torch; the missing package address is added. The Python tests pass in a clean copy without data or models. The new workflow itself runs for the first time after the push.

## 9. Known limits

- The "then" data for the recommendations was recorded on 2026-12-19, so differences there can only show up later.
- DVC holds copies of the data on this computer only. For the models it holds the fingerprints, not copies: they are 1 GB and the disk is full. **If this computer is lost, the models must be trained again.** A free online place for them belongs to Phase 10.
- Known holes remain in tools that do not run in the app: `pip`, `setuptools` and the backend's test tools.
- Everyone has to log in once more after this update.
