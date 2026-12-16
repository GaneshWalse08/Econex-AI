# D11: News data (Marketaux, Finnhub, GDELT)

Datasheet for the live headlines used by Module 6 (news sentiment) and Module 7 (news impact). Checked 15 December 2026.

## What is stored

| Collection | One row per | Main fields |
|---|---|---|
| `newsitems` | article | headline, snippet, publisher, canonical URL, publication time, when ECONEX collected it, provider, other sightings of the same story, provider tags ECONEX could not confirm |
| `newsarticles` | company–article link | company, `relation` (`about` or `mentioned`), the matched name, where it was found, the rule, sentiment (only for `about`) |
| `newsruns` | collection run | start and end, status, requests left, articles received, whether it caught up |
| `newsfeedwindows` | feed time window | start, end, next page, articles listed and received, status |
| `newsusage` | provider and UTC day | requests used, by purpose, and retries |
| `newssweep` | company | when its name was last searched, and how far back |
| `newshistorycheck` | month | articles the provider holds for that month |

ECONEX stores the headline, snippet, time and link, never the full article. Every headline on screen links to the publisher. Raw replies stay in `ml-service/data/raw/news/` (gitignored, not redistributed). The API token is never written to them.

**Live and historical news are kept apart.** Each link has `mode: live` or `mode: backfill`, and backfilled articles carry a "Historical" badge.

**Time zones.** Times are stored in UTC and shown in IST. Marketaux gives the publisher's time. GDELT gives only the time it first saw an article, which is labelled "first seen", not "published".

## Provider comparison

| Provider | Indian company news | Cost found | Decision |
|---|---|---|---|
| **Marketaux** | Yes: 12,584 Indian entities; tested on 10 companies | Free: 25 requests a day, 3 articles each. Basic: $29 a month, 2,500 requests a day, 20 articles each | **Used, free plan** |
| Finnhub | No: its documentation says company news is "only available for North American companies" | n/a | Rejected for company news. **Used for world news** since 16 December 2026 (see below) |
| Alpha Vantage | News is "powered by data from the GDELT Project" | Premium, from $49.99 a month | Rejected: paid access to a source we already support |
| Financial Modeling Prep | Not confirmed: its documentation site refused our request (403) | n/a | Rejected: unverified, and display needs an agreement |
| GDELT | Yes | Free | Its search API refuses our requests (429) and is not used. **Its bulk files are used** since 16 December 2026 (last section) |

## Why provider tags are not trusted

I read nine articles that Marketaux had tagged with a company:

| What the article was | Count |
|---|---|
| Really about the company | 1 |
| Market round-up | 5 |
| Wrong company (for example a GST guide tagged Infosys) | 3 |

ECONEX therefore decides the link itself, from the names in the text. A provider tag never creates a link.

| Rule | Result |
|---|---|
| The headline names the company | **About the company** |
| The headline names it, but is a list or round-up, names more than three companies, or is about an index | Only mentioned |
| The name appears only in the text | Only mentioned |
| Only the provider's tag says so | No link; the tag is kept as "unverified" |

Only "about" links reach FinBERT and Module 7. Both refuse any other link with an error, and tests cover this.

**Matcher accuracy**, against human company labels on 10,753 Indian headlines (SEntFiN, 126 of our companies): precision **0.993** (2,027 right, 14 wrong), recall **0.921** (174 missed).

Two limits:
- Recall is measured only for companies whose names we know.
- SEntFiN says which companies a headline names. It does not test the "about" versus "only mentioned" decision, which has no measured accuracy yet.

## Duplicates

Two items are the same story if any of these holds:
- the cleaned URL is the same;
- the headline is the same, within 48 hours;
- at least 85% of the words match, with the same numbers and the same companies, within 48 hours.

The same-companies condition matters: without it, "Mahindra & Mahindra shares rise…" and "Tech Mahindra shares rise…" were merged.

## How the feed is collected

One India-wide feed serves every company. Each article is checked against all our companies, so watching 115 costs no more than watching one.

- **Windows:** each run opens a time window from the end of the last one to 15 minutes ago. The 15 minutes let late-listed articles appear.
- **Checkpoint:** a window's limits never move, so its pages stay in place. If a run runs out of requests, a later run continues at the next page.
- **Order:** newest window first, then older unfinished ones.
- **Giving up:** a window unfinished after 7 days is closed and counted as missed.
- **Name searches:** only in the day's last run, and only if the feed is complete. Companies without news for longest go first, 10 per request. The search looks before the first window, because later articles are already in the feed.

**Simulated result** (14 days, made-up articles, three random schedules, no outages). This is not a live measurement:

| Articles listed per day | Feed received, new method | Feed received, old method | Name searches per day |
|---|---|---|---|
| 50 | 100% | 82% | 3.7 |
| 60 | 100% | 73% | 0.7 |
| **74 (Marketaux's average)** | **91%** | **62%** | 0 |
| 90 | 78% | 53% | 0 |

The old method also made 8 name searches a day, which this comparison leaves out. At 74 articles a day, 24 requests can return 72 at best, and half-filled last pages waste some of that.

## Limits, retries and logging

- **Daily allowance:** 25 requests per UTC day, reset at 05:30 IST. 24 are planned and one is kept for a retry.
- **Sharing:** the remaining requests are divided over the runs still to come that day. A quiet run leaves more for later ones.
- **Counting:** every attempt, including retries, is counted in the database (`newsusage`) *before* it is sent. The step is atomic, so two programs cannot pass the limit together. The provider's own counter can lower our number, never raise it.
- **Server or network errors:** retried after 5 and 30 seconds, three attempts in all.
- **Too many requests (429):** waits as long as the provider asks, or 60 seconds.
- **Allowance used up (402):** the run stops and is recorded as `quota_exhausted`. It is not retried.
- **Schedule:** 8 runs a day, every 2 hours from 07:10 to 21:10 IST.

## Coverage

| Check | Result |
|---|---|
| ESG companies in our name list | 115 of 115 |
| Offline pipeline test, every company in the list | 146 of 146 link correctly |
| Live test through the provider | 10 companies, 21 requests |
| New feed method against the real service, first run (16 December 2026, 07:03 IST) | 3 requests, 9 new articles, no duplicates, pages read in order. 64 articles were listed for the period, so 55 were left for later runs |
| Stored after that run | 19 articles: 2 companies with news about them, 13 only mentioned, 100 with none |

The news page shows these numbers live: companies with news, articles collected, feed coverage and requests used.

Two limits:
- Small companies will often have no headline. That means "none collected", not "nothing happened".
- Feed coverage compares ECONEX with Marketaux's India feed, not with all Indian news.

## Twelve months of history

| | |
|---|---|
| India-tagged English articles, last ~11 months | 24,492 (about 74 a day) |
| Estimate for 12 months | about 27,000 |
| Free plan | about 9,000 requests: roughly a year |
| Basic plan ($29 a month) | about 1,350 requests: within one day's allowance |

The history exists, but the free plan cannot fetch it in a useful time. These are totals from the provider. A month-by-month check (`history-check`, 12 requests) has not been run, so gaps in single months are possible.

## Licence

From the Marketaux terms of service (last updated 10 January 2021):

| Question | What the terms say |
|---|---|
| University project | Licence is for "personal, non-commercial use". This appears to fit |
| Commercial use | Not allowed without approval |
| Automated collection | Automated access to the **website** is not allowed. The terms have no separate clause about the API |
| Storing headlines | No clause found |
| Showing headlines to users | No clause found |

**Conclusion: not fully verified.** Automated API collection, storage and display are neither clearly allowed nor forbidden. Ask for written confirmation before any public deployment. This is a reading of the terms, not legal advice.

### Draft message to Marketaux (https://www.marketaux.com/contact)

> Subject: Permission for use in a non-commercial university project
>
> Hello,
>
> I am a student building a non-commercial university project that studies news about Indian listed companies. I use your free API plan. Could you please confirm whether the following is allowed?
>
> 1. Calling the API automatically on a schedule, within the plan's limits.
> 2. Storing the headline, snippet, publication time, source and link in our project database.
> 3. Showing headlines inside the project, each linking to the original article, with credit to Marketaux.
> 4. Using the stored headlines to evaluate a sentiment model, and publishing only summary results in our report.
>
> We do not store or show full articles, and we do not resell or share the data. Please tell me if you need a particular form of credit.
>
> Thank you.

## Commands

Run from `ml-service/`:

```
python -X utf8 -m src.news.pipeline live                    # one collection run
python -X utf8 -m src.news.pipeline sweep --requests 3      # name searches by hand (counts towards the 25)
python -X utf8 -m src.news.pipeline coverage                # which companies have news
python -X utf8 -m src.news.pipeline history-check           # articles per month, 12 requests
python -X utf8 -m src.news.pipeline evaluate-matching       # matcher against SEntFiN
python -X utf8 -m src.news.pipeline world                   # Finnhub and GDELT, one hourly run
python -X utf8 -m src.news.gal collect --from 2026-06-01    # past headlines, resumable
python -X utf8 -m src.news.gal build                        # clean and score them
python -X utf8 -m src.news.pipeline impact                  # Module 7 on the past headlines
```

## Added 16 December 2026: Finnhub world news, all news shown, sector view

**Why Finnhub was rejected before and is used now.** It was rejected for *company* news, which its documentation limits to North American companies. Its *market news* (lists: general, forex, crypto, merger) has no such limit, but it is mostly world news. It is collected next to the Indian feed and does not replace it.

| Topic | Detail |
|---|---|
| Key | `FINNHUB_API_KEY` in `ml-service/.env`; sent in a header, never logged. Without it the run reports `not_configured` and everything else works |
| Schedule | Every hour at :35, 4 requests; catch-up when the last run is over 90 minutes old. Only while ECONEX runs |
| Checkpoint | `newscursors`: highest article id per list, moved after storing |
| Terms | [Read 16 Dec 2026](https://finnhub.io/terms-of-service): plans are "strictly for personal use"; no redistributing or sharing data or derived results without written approval; data must be deleted when the subscription ends. **A public deployment needs written approval first** |
| Status | Working since 16 December 2026. First run: 4 requests, 217 articles received, 216 new |

**Sectors** (`src/news/sectors.py`). An article is filed under a sector when its headline names a company or word of that sector. The summary is used only when the headline gives nothing and exactly one sector is found. No match means no sector. "Whole market" holds economy-wide news. The sentiment model reads the headline once per sector, with the matched word as the subject.

- Correction rule: the model learned that "rises" is good. For inflation, deficits, unemployment and bad loans the answer is turned round when it contradicts the headline. Example that led to it: "India's current account deficit may rise" was read as good news.
- The tagging has been checked by eye on 35 stored headlines, not measured on a labelled set. The sentiment model was tested on Indian headlines, not on world news.
- World articles are linked to a company only if they name India, or one of our companies by a name nobody else has ("Kotak Bank"). "Siemens" there is the German company.

**Sector by day** (`src/news/sector_impact.py`, collection `newssectordaily`). News after 15:30 IST counts for the next trading day. Sector move = plain average of the followed companies' daily returns; the relative move subtracts the NIFTY 50. It shows mood and move side by side and does not claim a cause.

## Added 16 December 2026: GDELT bulk files, live and historical

**Why.** GDELT's search API still refuses us (HTTP 429, one polite test on 16 December), and its reply points larger users to its bulk files. ECONEX now reads those: the [GDELT Article List](https://blog.gdeltproject.org/announcing-the-gdelt-article-list-rss-feed/).

| Topic | Detail |
|---|---|
| Licence | Free for any use, with a citation and link to [The GDELT Project](https://www.gdeltproject.org/about.html). The articles still belong to their publishers |
| Contents | Headline, link, site, short description, language. About 190 files and 140 MB a day, worldwide, back to 2020 |
| What is kept | English headlines that name one of our companies, from an Indian site or naming India. On 15 December 2026 that was 239 of 490,554 articles |
| What is dropped | Share price pages, forum pages, and articles more than 48 hours older than the file |
| Time used | When GDELT first **saw** the article, from the file's own UTC name. The "date" field is not used as the time: some sites write Indian time and call it UTC, which would put news in the wrong trading day |
| Storage | Files are read in memory and never saved. Past months stay in local files and are not shown on the news pages |

**Live** (`gal.live`, part of the hourly news run): reads on from the last minute stored, at most 24 hours back. The first run added 189 articles. ESG companies with a headline about them went from 2 to 50 of 115 that evening.

**History** (`python -m src.news.gal collect --from 2026-06-01`, then `build`): one file per day, resumable. A day is saved only if every request got a clear answer, and the impact test refuses to run if a day is missing.

| History collected | |
|---|---|
| Period | 1 June to 15 December 2026, 198 of 198 days |
| Read | 37,255 files, 24.6 GB, 87,003,149 articles |
| Kept after collection | 41,084 headlines |
| After cleaning | 25,631 headlines, 27,590 company links, 146 companies, 454 websites |
| Per day | About 133 headlines on a normal day, 26 on the quietest |

Cleaning removes quote, car-listing and login-help pages, headlines that only mention a company, and repeats. GDELT can see an old page again weeks later, so a link or an exact headline counts once, at its first sighting. An article whose link carries a date more than two days old is dropped, in live collection too.

**Links checked by hand:** of 170 random "about" links, 3 were wrong. Two causes were fixed. One kind remains: "Indian Oil Company" used for a different oil company.

Limits: GDELT does not see every Indian site or article, and company news reaches a sector only through the companies ECONEX follows.
