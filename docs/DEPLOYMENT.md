# Putting ECONEX AI online, for free

Live: https://econex-ai-chi.vercel.app

| Part | Where | Why |
|---|---|---|
| Website, backend (`backend/src/online.js`), Python service (light) | [Vercel](https://vercel.com) Hobby plan, one project with three services (`vercel.json`) | One address for everything. The Python service has no public address; only the backend can call it |
| Database `econex_live` | MongoDB Atlas, the existing free cluster | Separate from `econex`, so personal accounts and portfolios on the laptop are never online |
| Prices, news every 3 hours, weekly and monthly updates, daily model check | GitHub Actions (`.github/workflows/online-*.yml`) | Free for public repositories |

## What is different from the laptop version

- **News comes from GDELT only.** The terms of Finnhub do not allow public display, and those of Marketaux are unclear.
- **Boxes where a visitor types text** ("Check a claim", "Try a headline") use the small tested models (logistic regression, keyword search). The stored greenwashing results come from the large ones (DistilBERT), copied from the laptop. The pages say so.
- **News headlines are read by the small tested model** (TF-IDF + logistic regression), stored ones included: FinBERT (219 MB even in half precision) does not fit the free 512 MB database next to the rest. Once it is there (`python -m src.online.publish models --set jobs`, then commit `config/online_models.json`), the news job uses it by itself. Half precision gave the same answer as full precision on all 1,059 test headlines.
- **The news job reads GDELT's files of the last 24 hours** each time. A gap of more than a day (for example when GitHub pauses the schedule) is not filled by itself.
- **GitHub pauses scheduled workflows in a public repository after 60 days without a commit.** Actions → the workflow → *Enable workflow* starts it again.
- **Prices change after the market closes**, not during the day.

## Set-up

1. **Database user.** Atlas → Database Access → Add New Database User. Choose *Specific Privileges*: `readWrite` on database `econex_live`. The website then cannot open any other database.
2. **Network.** Atlas → Network Access → Add IP Address → *Allow access from anywhere*. The free servers have changing addresses; the database stays protected by its password, so use a long random one.
3. **Fill the database**, on the laptop: in `ml-service`, run `python -m src.online.publish data`, then `python -m src.online.publish models --set web` and `--set jobs`. Commit `config/online_models.json` afterwards.
4. **Vercel.** Import the GitHub repository and add these environment variables for Production:

   | Name | Value |
   |---|---|
   | `MONGODB_URI` | the address of the new database user, with `/econex_live` before the `?` |
   | `JWT_SECRET` | new random text, at least 32 characters |
   | `ML_SERVICE_API_KEY` | new random text, at least 16 characters |
   | `GEMINI_API_KEY`, `GROQ_API_KEY` | optional: without them the assistant words its answers itself |

5. **GitHub.** Repository → Settings → Secrets and variables → Actions → New repository secret: `MONGODB_URI`, the same value as above. Then Actions → *Website data* and *Website news* → Run workflow, once each.

To publish a new version: `vercel deploy --prod` from a fresh clone of `main` (the working folder holds large local files that must not be uploaded). If the GitHub repository is connected in the Vercel project settings, every push to `main` does it.

## Good to know

- **Limits of the free plans.** Vercel: 4 hours of computing time and 100 GB of traffic a month, for personal, non-commercial use; a project over its limit is paused, not billed. Atlas: 512 MB for the whole cluster, so check the size now and then.
- **GitHub stops schedules after 60 days without a commit.** It sends an e-mail; press *Enable workflow* on the Actions page.
- **The first visit after a quiet time is some seconds slower**, because the servers start on demand.
- **Login limits are counted per running server copy**, so they are a little looser than on one server.
- **Yahoo Finance data is for personal and research use.** It suits a study project in a CV, not a commercial product.
- **Remove everything:** delete the Vercel project, drop the database `econex_live`, disable the two workflows.
