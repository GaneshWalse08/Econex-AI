# Phase 6 Report: Investor Profile and Recommendations (Module 8)

*Written as I would explain it to an interviewer: what was built, how it was tested, what the results really are, and what is still missing.*

> **Status (2026-12-16): built and tested.**
> - A user answers a short questionnaire and gets a risk level, with every point shown.
> - ECONEX then suggests up to 10 companies, with reasons and warnings for each.
> - Three methods are compared: rule-based, content-based and hybrid. The hybrid is the main list.
> - **The lists follow the user's answers. They are not proven to earn more than the market,** and the page says so.

---

## 1. "What question does this module answer?"

*Which of the 146 companies fit this person's goal, risk level and ESG priorities, and why?*

It does not answer "which share will rise?". ECONEX has no return forecast that passed its tests, so none is used.

## 2. "How is the risk level decided?"

By fixed points, not by a model. There are two scores out of 100:

| Score | Questions |
|---|---|
| Risk you **can** take | when the money is needed, emergency savings, income, share of savings invested |
| Risk you **want** to take | reaction to a fall, biggest acceptable fall, experience |

**The lower score counts.** A bold answer cannot outweigh a weak financial cushion. Money needed within 3 years is always "Cautious".

| Level | Score | Effect on the Hybrid and Rules lists |
|---|---|---|
| Cautious | below 35 | calmest 40% of shares only, no recent loss-makers |
| Balanced | 35 to 64 | calmest 75% of shares |
| Adventurous | 65 or more | no limit on price swings |

## 3. "What does ECONEX know about each share?"

Nine features, each from 0 to 100: environment, social, governance, financial health, growth, low price for its profit, dividends, calm price and size.

- **Missing data stays missing.** 31 companies have no ESG score. They earn no ESG points and the page says why. They are never given a zero or an average score on screen.
- **Collapsed profits do not look cheap.** The P/E uses the less flattering of last year's profit and the last 12 months. This matters: one company had a P/E of 5 on last year's profit and 58 on the last 12 months.

## 4. "How do the three methods differ?"

| Method | How it works | Weakness |
|---|---|---|
| **Rule-based** | Applies the limits, then gives full, half or no points per feature, times its weight | Two companies either side of a cut-off are treated very differently |
| **Content-based** | Cosine similarity between the user's wishes and the company's strengths | Does not know limits |
| **Hybrid** | Applies the limits, then averages both rankings. At most 3 companies per business type, unless that leaves the list short | Two systems to explain |

The weights come from one fixed table. They are a design choice, not learned, because there is no record of what real investors chose.

## 5. "What were the results?"

### Test 1: do the lists follow the answers?

500 **made-up** investor profiles, 10 companies each.

| Method | Breaks a limit | Fit (0–100) | Biggest business type | Stability |
|---|---|---|---|---|
| **Hybrid** | **0%** | 69.9 | 24% | 89% |
| Rule-based | **0%** | 69.1 | 25% | 86% |
| Content-based | 33% | **72.0** | 25% | 90% |
| 10 biggest companies | 37% | 56.6 | 40% | – |
| 10 highest ESG scores | 16% | 56.8 | 20% | – |

- **Why hybrid is the main list:** it never breaks a limit, and it is slightly better than rules alone on fit and stability.
- **The gain over rules is small:** 0.8 points of fit. It is statistically clear across 500 profiles, but a user would hardly notice it.
- **Content-based has the best fit only because it ignores limits.** A third of its suggestions break one.
- **Fit is partly circular.** It uses the same weights as the methods, so it shows that they do what they say, not that the advice is good.

### Test 2: what if the lists had been followed?

Every quarter from August 2023 to November 2026 (13 quarters), using only prices and accounts that were public at the time, with a 0.2% trading cost.

| Example investor | Hybrid, a year | All companies equally, a year | Difference per quarter (95% range) |
|---|---|---|---|
| Cautious | +4.9% | +14.4% | −2.4% (−5.4% to −0.05%) |
| Balanced | +13.3% | +14.4% | −0.4% (−2.1% to +1.2%) |
| Growth | +21.2% | +14.4% | +1.6% (+0.03% to +3.5%) |

**My reading: no reliable evidence either way.**
- 13 quarters is a very small sample, and nine comparisons were made, so one or two "clear" results are expected by chance.
- The cautious list did worse than simply holding everything. Calmer shares lagged in a rising market.
- All returns are flattered, because today's company list leaves out companies that failed. Only differences between columns mean anything.
- ESG, dividends and P/E could not be tested, because ECONEX has no past versions of them.

## 6. "How was it tested as software?"

| Suite | Result |
|---|---|
| ML service (pytest) | 223 passed |
| Backend (jest) | 102 passed |
| Frontend (vitest) | 90 passed |
| Frontend production build | OK |
| Browser, desktop and phone, real data | no console errors or failed requests |

The tests check, among other things, that no limit is ever broken, that a missing ESG score never helps a company, and that the past-data test cannot see the future.

**Problems found while testing, and fixed:**
- **Missing closing prices (an older bug).** The price catch-up took a midday quote for the day's close, so 15 December was never loaded. It now checks the stored closing price, and has loaded that day.
- Cheap-looking P/E values on collapsed or one-off profits (section 3).
- A "green claims" warning appeared on every company, so it told the user nothing. It is now in the score details.

### Layout, simplified after user feedback

The first version showed too much at once. Now:
- **Investor Profile:** one step open at a time, each question is a dropdown.
- **Recommendations:** each company is one row. Clicking it opens the company's full page. A star saves it to the watchlist, and "Save all to watchlist" saves the whole list.
- **Reasons, scores and test results** open only on request. A suggestion that breaks a limit still shows that openly.
- **Every page:** method and test details are closed until clicked. Turning "Beginner explanations" off hides all help boxes.

## 7. "What is missing?"

| Gap | Why |
|---|---|
| Testing with real people | There are no users yet. Their feedback would also allow learned weights |
| News in the ranking | Only a few companies have news so far. It is shown, but does not change the order |
| ESG for 31 companies | No BRSR filing loaded |
| Ratings of suggestions (like / dislike) | Not built: nothing would use it yet |

Building and saving portfolios is Phase 7.

## 8. Where things are

- **Pages:** `/onboarding` (Investor Profile), `/recommendations`
- **ML service:** `ml-service/src/reco/` (`features.py`, `engine.py`, `evaluate.py`), `POST /ml/recommend`
- **Backend:** `investor.service.js` (risk points), `recommendation.service.js`, routes `/api/investor/profile` and `/api/recommendations`
- **Data:** `investorprofiles` (one per user, private, can be deleted on the page), `recommendationfeatures` (rebuilt after every end-of-day update)
- **Commands** (from `ml-service/`): `python -m src.reco.features`, `python -m src.reco.evaluate run`

This is a student project. The suggestions are ideas to research, not investment advice.
