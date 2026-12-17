# Phase 7 Report: Portfolio Optimizer, Suggested and Saved Portfolios (Module 9)

*Written as I would explain it to an interviewer: what was built, how it was tested, what the results really are, and what is still missing.*

> **Status (2026-12-18): built and tested.**
> - A user chooses shares and an amount. ECONEX shows four ways to split the money, as whole shares in rupees with the cash left over.
> - Suggested Portfolios offers three ready-made starting points: "For you" (from the investor profile), "By business type" and "Overall".
> - Any of them can be saved, renamed, changed, deleted and followed against the NIFTY 50.
> - **Nothing is ever bought or sold, and no return is promised.** All numbers come from past prices.
> - In a 2018–2026 test the risk-based mixes were **calmer** than an equal split, but **not clearly more profitable**. The page says so.

---

## 1. "What question does this module answer?"

*Given these shares and this amount, how could the money be split, and what did each split look like in the past?*

It does not answer "which split will earn the most?". ECONEX has no return forecast that passed its tests (Modules 4, 7 and 8 all say so), so **past average returns are not used to build any mix.** They are only used in the test, by a "return-chasing" method, to show what happens when you do.

## 2. "What are the four mixes?"

| Mix | Idea | How |
|---|---|---|
| Equal split | Same money in each share | Equal weights, adjusted to the limits |
| Lowest risk | Smallest ups and downs of the whole | Minimum variance |
| Balanced risk | Each share adds the same amount of risk | Risk parity (equal risk contributions) |
| ESG-tilted | Lowest risk, but with a better ESG score | Minimum variance with ESG ≥ equal split's ESG + 5 points (capped below the best possible) |

All mixes are long-only and fully invested, with the user's limits: at most X% in one share (default 20%) and Y% in one business type (default 40%). A share the user ticks **Keep** gets at least 2%. If the limits cannot be met (for example, 3 shares with a 20% limit), they are raised and the page says why.

**"Current market conditions"** means the risk numbers use the last 12 months of daily prices (dates shown), with a Ledoit–Wolf shrunk covariance, which is steadier than the raw one with few days and many shares. The page also shows how much the shares moved together, the NIFTY 50's ups and downs and India VIX, each against its own typical level.

**Whole shares.** The target weights are turned into whole shares at the latest closing price. Leftover cash buys one more share of whichever stock is furthest below its target, but **never past the user's limits.** A share costing more than its part of the money is not bought, and the page names it.

## 3. "How was it tested?"

A walk-forward test, the way it would have worked in real time:

- Every month from January 2018 to December 2026 (108 months), each method rebuilt its portfolio from **only the prices known the day before.**
- Between rebuilds the weights drift with prices. Every trade pays 0.2%.
- Each month uses every one of the 146 companies with at least 200 days of prices in the 12 months before (124 to 145 of them).
- Limits: 10% per share, 30% per business type.
- Compared against an equal split and the NIFTY 50 itself.
- Differences were checked with a block bootstrap (3-month blocks, 5,000 draws), and the p-values were corrected for testing three methods (Holm).

## 4. "What were the results?"

| Method | Return a year | Ups and downs a year | Return per risk | Worst fall | Traded a year |
|---|---|---|---|---|---|
| Equal split | 19.6% | 17.6% | 1.11 | −37.2% | 75% |
| Lowest risk | 19.2% | 12.7% | 1.51 | −26.6% | 380% |
| Balanced risk | 19.6% | 15.7% | 1.25 | −33.7% | 98% |
| Return-chasing (max Sharpe, test only) | 23.2% | 17.9% | 1.30 | −35.0% | 686% |
| NIFTY 50 | 10.5% | 16.8% | 0.62 | −38.4% | — |

What this means:

- **Lowest risk was clearly calmer:** 4.9 points less ups and downs (95% range 4.1 to 5.7), and calmer in all three periods (2018–20, 2021–23, 2024–26). Its better return per risk was **not** clear after correction (p = 0.21). In 2024–26 it earned 5.4% a year against the equal split's 10.4%. It also trades a lot (380% a year).
- **Balanced risk** was calmer by 1.9 points, had a smaller worst fall (by 3.5 points) and a slightly better return per risk (+0.14, range 0.03 to 0.25, Holm p = 0.047). This is the only "better" result, and it is small.
- **Return-chasing** looked best on return, but none of its differences were clear, and it traded 686% a year. This is why past returns are not used to build mixes.
- **The equal split beat the NIFTY 50 by about 9 points a year, but part of that is not real.** The test uses today's list of companies, so firms that failed or were dropped since 2018 are missing (survivorship bias). Every row looks better than it really was; only the differences between methods mean something.

## 5. "Suggested Portfolios: how are they picked?"

Shares are picked with the Module 8 hybrid ranking, then split by one of the methods above:

| Kind | Shares | Split |
|---|---|---|
| For you | Top 12 for the user's profile, at most 3 per business type | Cautious → lowest risk; ESG very important → ESG-tilted; otherwise balanced risk |
| By business type | Top 12 of the chosen types, spread evenly | Balanced risk |
| Overall | Top 2 of every business type (up to 20) for an average investor | Balanced risk, at most 25% per type |

Each suggestion shows the reason for the shares and for the split, and compares it with an equal split of the same shares. "For you" asks the user to fill in the investor profile first. "An average investor" is the Module 8 balanced profile, which leaves out the bumpiest quarter of all shares.

## 6. "Saved portfolios"

- Up to 20 per user, each with up to 40 holdings. Each one stores the shares, the price on the day it was saved, the cash and the settings used. It is private to the user.
- The portfolio page shows its value since it was saved next to the same money in the NIFTY 50. The chart uses adjusted prices, so dividends count as reinvested. The list page compares prices only, and says so.
- Changing the shares restarts the "since saved" date, with a warning first. Deleting takes two clicks.
- Users can also enter their own shares by hand ("Create a portfolio yourself").

## 7. "What was checked?"

- **Automated tests:** ML service 17 new (limits, risk parity, ESG tilt, Keep, price breaks, whole shares within limits, no look-ahead in the backtest, bootstrap, endpoints) — 256 in total pass; backend 12 new — 114 pass; frontend 10 new — 101 pass. The production build works.
- **Browser, with real data,** at 1440 px and 390 px with beginner help on: build a mix, open the test, save, view the detail page, Overall and By business type suggestions, the list, and delete. No console errors, no failed requests, no sideways scrolling.
- **Found and fixed in the browser check:** whole shares bought with leftover cash could push a share past the user's limit (20.8% with a 20% limit); a hidden help pop-up made the page scroll sideways; uneven decimals ("54" next to "50.9").

## 8. "What is missing or limited?"

| Limit | Why |
|---|---|
| ESG-tilted is not in the past test | ESG scores exist for FY26 only. Using them in 2018 would be looking into the future |
| Survivorship bias | Only companies listed today are in the test |
| Taxes, and costs other than 0.2% a trade | Not modelled |
| Lowest risk trades a lot | 380% a year would cost more in practice |
| Covariance from 12 months | Calm years can make the next year look safer than it is |
| No rebalancing alerts | The saved portfolio is followed, not managed |

## 9. Where things are

- **Pages:** `/portfolios/new` (Portfolio Optimizer), `/portfolios/suggested` (Suggested Portfolios, its own menu item), `/portfolios` (My Portfolios), `/portfolios/:id`
- **ML service:** `ml-service/src/portfolio/` (`optimizer.py`, `suggest.py`, `evaluate.py`, `data.py`), `POST /ml/portfolio/optimize`, `/suggest`, `/track`
- **Backend:** `portfolio.service.js`, routes `/api/portfolios` (optimize, suggest, evaluation, list, create, detail, update, delete)
- **Data:** `portfolios` (one per saved portfolio, private), test results in `modelevaluations` (module M9)
- **Command** (from `ml-service/`): `python -m src.portfolio.evaluate run`

This is a student project. The portfolios are ideas to research, not investment advice.
