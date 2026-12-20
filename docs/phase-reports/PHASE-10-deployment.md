# Phase 10 Report: Free Deployment and Documentation

> **Status (2026-12-19): live at https://econex-ai-chi.vercel.app.** Open: the automatic news update (the model does not fit in the free database yet) and the first scheduled price update on GitHub.

## 1. The problem

ECONEX needs a website, a Node server, a Python service with large AI models, a database and daily jobs. Free hosts give little memory, no disk, and no background jobs.

| Looked at | Result |
|---|---|
| Hugging Face Spaces | Free servers for Python apps now need a paid plan |
| Render, free | 512 MB memory, sleeps after 15 minutes, about a minute to wake: poor for a link in a CV |
| **Vercel, free** | 2 GB memory, all three parts at one address, starts in seconds. **Chosen** |

## 2. The solution

- **Vercel** runs the website, the backend and a light Python service. The Python service has no public address.
- **GitHub Actions** does the heavy work on a schedule: prices, FinBERT on new headlines, weekly statements, the daily model check.
- **A separate database** holds a copy of the public data only. The publishing script has a fixed list of what may be copied; accounts, sessions, portfolios, watch lists, investor answers and chats are not on it, and an unknown collection is reported, not copied.
- **Model files** travel through that private database. Each has its SHA-256 in `config/online_models.json`, and a file that differs is refused.

Set-up and limits: [DEPLOYMENT.md](../DEPLOYMENT.md).

## 3. What changes for a visitor

| | Laptop | Website |
|---|---|---|
| News sources | GDELT, Finnhub, Marketaux | GDELT only, because of the other providers' terms |
| Stored news moods, claims in reports | FinBERT, DistilBERT | the same stored results |
| "Try a headline", "Check a claim" | large models | small tested models; the page says so |
| Proof search in "Check a claim" | sentence vectors + keywords (right passage in the first 5: 73%) | keywords only (53%) |
| Ready-made portfolios | 21 s to compute | read from the database: 0.9 s |

## 4. How it was tested

- The production build, the online backend and the light Python service ran on the laptop against the online database, with only the packages the free host gets.
- 23 pages opened in a real browser without an error; the light Python service used 209 MB of memory and the backend 111 MB.
- FinBERT in half precision: same answer on all 1,059 test headlines tried, largest change of a probability 0.002.
- Automatic tests: ML 307, backend 196, frontend 156.

**Found and fixed on the way**
- The small news model could only be loaded by its own training script. No test had seen it, because the large model is used on the laptop.
- The dashboard still promised a feature "in Phase 4", and a tiny fall was shown as −0.00%.

- **On the live site:** all 23 pages opened without an error; sign-up, sign-in, log-out, profile, recommendations, watch list, saving, improving and deleting a portfolio, "Check a claim", "Try a headline" and the assistant all worked; no page is wider than a phone screen.
- The database login of the site can open `econex_live` only; the owner's other databases refuse it. Login limits are counted per visitor and cannot be bypassed with a made-up address.

**Found on the live site and fixed**
- The first assistant question took 18 to 23 seconds: 17 of them downloaded the search model at every start. It is now part of the site: 3 seconds.
- P/E was "not available" for Infosys and HCL, which report in dollars. Yahoo's own figure is now shown and named.

## 5. Still open

- **News:** 629 stored headlines, no automatic new ones until FinBERT (219 MB) fits in the 512 MB database. Then switch on the schedule in `online-news.yml`.
- **Prices:** the first scheduled run on GitHub has not happened yet. Yahoo sometimes refuses data-centre addresses; if so, the job fails visibly.
- The first visit after a quiet time waits a few seconds for the servers to start.
