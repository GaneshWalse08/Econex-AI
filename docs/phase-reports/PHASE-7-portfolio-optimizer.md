# Phase 7 Report: Portfolio Optimizer, Suggested and Saved Portfolios (Module 9)

*Written as I would explain it to an interviewer: what was built, how it was tested, what the results really are, and what is still missing.*

> **Status (2026-12-18): built and tested.**
> - A user chooses shares and an amount. ECONEX shows four ways to split the money, as whole shares in rupees with the cash left over.
> - Suggested Portfolios offers three ready-made starting points: "For you" (from the investor profile), "By business type" and "Overall".
> - Any of them can be saved, renamed, changed, deleted and followed against the NIFTY 50.
> - **Update 2026-12-18:** a saved portfolio can also be **improved**: before and after, the whole shares to sell and buy, a weak-share check with swaps, past outcome ranges and the efficient frontier (section 7).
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

### Ready-made portfolios (18 Dec 2026)

Suggested Portfolios is now a gallery of 18 named drafts. The user opens one, enters an amount, and sees the circle, the ₹ and the whole shares per company, then can save it. "Made for you" and "Choose business types" (the earlier options) are still there.

| Group | Drafts | One rule each |
|---|---|---|
| Greener | Greenest, Planet first, People first, Well run, Green and strong | Highest ESG, Environment, Social or Governance score; or ESG and financial health together |
| Aiming for return | Past winners, Fast growing, Regular income, Low price | 3-year price growth; sales and profit growth; dividend yield; lowest P/E. All need a financial health score of at least 40 and no loss |
| Safer | Calm ride, Strong finances, India's biggest, A bit of everything | Lowest ups and downs; best financial health; largest market value; 2 best-ranked per business type |
| One business type | Banks, Technology, Health, Energy, Everyday life | 8 best-ranked companies of those business types |

- The named drafts take 10 companies, at most 2 per business type (the one-business-type drafts take 8), and skip shares above ₹15,000 each. A company without the needed fact is left out, never guessed.
- The money is split with balanced risk (Calm ride: lowest risk).
- **All the money is used:** a company whose one share costs more than its part is left out and named, and the rest is split again. In a check of all 18 drafts, at most ₹101 of ₹1,00,000 and ₹429 of ₹50,000 stayed. With ₹5,000 up to ₹691 stayed; there the limits are doubled so that more can be invested.
- **Honesty:** names say how companies were chosen, not what they will earn. "Past 3 years" uses companies picked today, so it looks better than real life; the page says so. The drafts themselves were not tested on past data.
- Risk word: the mix's ups and downs against the NIFTY 50 over the same 12 months (Low under 0.95 times, Medium up to 1.1, High above).

## 6. "Saved portfolios"

- Up to 20 per user, each with up to 40 holdings. Each one stores the shares, the price on the day it was saved, the cash and the settings used. It is private to the user.
- The portfolio page shows its value since it was saved next to the same money in the NIFTY 50. The chart uses adjusted prices, so dividends count as reinvested. The list page compares prices only, and says so.
- Changing the shares restarts the "since saved" date, with a warning first. Deleting takes two clicks.
- Users can also enter their own shares by hand ("Create a portfolio yourself").

## 7. "Can I improve a portfolio I already saved?"

Yes: Portfolio Optimizer → "Improve a saved portfolio", or "Improve this portfolio" on a saved portfolio's page. The user picks a goal (balanced risk, lowest risk, ESG-tilted, equal split, or "highest past return per risk"), the limits, and optionally money to add.

| Part | What it shows | How |
|---|---|---|
| What this means | A few sentences on the result | Written by fixed rules from the numbers below. No AI model writes or calculates them |
| Before and after | Money per business type (two donuts, same colour per type), ups and downs, worst fall, ESG score, largest holding | Both mixes described from the same 12 months of prices |
| What to sell and buy | Whole shares per company, ₹ amounts, turnover, cost at 0.2% a trade | Today's shares at the latest close against the goal's mix; leftover cash never buys past a limit |
| Shares to look at | Shares breaking a fixed rule, with better-ranked shares of the same business type to try | Rules: ≥1.5× as much of the risk as of the money (and ≥10% of the risk); above the stock limit; bottom third of the Module 8 ranking, or left out by it |
| What the money became in the past | Worst, typical and best result over every past 1, 3 and 5-year period, for today's mix, the new mix and the NIFTY 50 | Constant weights, from the day the youngest share listed; about one period starts each month |
| Efficient frontier | The calmest mix for each level of past return, with today's mix, the new mix and the other methods marked | Past 3-year returns, within the user's limits |
| Keep the result | Save as a new portfolio, or replace the shares of the saved one (after a warning that its record restarts) | |

**Honesty changes from the requested design.** The reference screenshots showed an "expected return of 102%" and a ₹16.9 lakh 5-year projection. Those come from assuming one past year repeats. ECONEX shows the range of past outcomes instead, labelled as past. "Maximize return" is offered as "Highest past return per risk", with a warning that it was not clearly better in the 2018–2026 test.

**Hindsight is the main trap here, and the page says so.** On a real 8-share test portfolio holding Adani Enterprises, today's mix "would have" turned ₹1.48 lakh into ₹8.6 lakh over a typical past 5 years, against ₹4.9 lakh for the calmer balanced mix and ₹2.8 lakh for the NIFTY 50. That gap exists only because we already know which shares rose. The verdict says this in words whenever today's mix looks better in the past.

**Found and fixed in the browser check:** after a swap, "today" was described without the share being swapped out; alternatives could rank lower than the share they would replace; the cash was missing from the first sentence; the facts table stretched to the donut height.

### Simplified screens (18 Dec 2026)

The first version showed every number at once and was too hard for a new user. The calculations are unchanged; the screens now answer four questions in order:

1. **What do you want?** Balance it, make it calmer, or make it greener. The answer loads by itself.
2. **Two circles, side by side.** "Your portfolio now" and "Better portfolio". Each slice is one company, with the same colour in both, its part of the money, its shares and ₹. Below each circle: the biggest slice and what a 10% fall of it would cost.
3. **What to change, and why.** Each line says SELL or BUY, how many shares, about how many ₹, and one reason taken from that share's own numbers.
4. **Save it.** Save as a new portfolio, or replace the old one (asks first).

If nothing needs changing, the page says so. If the old portfolio grew more in the past, the page says that too. The parts in the table above (swaps, all numbers, past outcomes, frontier, tests) are under "More details", closed at first. "Build a new one" and Suggested Portfolios use the same simple layout.

**The whole amount is used.** NSE shares can only be bought whole, so a few rupees can remain. Earlier the strict limits also blocked useful last shares. Now a last step trades single shares between companies until almost nothing is left; whole shares may pass a limit by at most 1 percentage point. In the browser check, ₹1,00,000 in Infosys, NTPC and HDFC Bank left ₹11 instead of ₹959 (Balanced); the other styles left ₹69 to ₹203.

**The starting limit now follows the number of companies.** A 20% limit with 3 companies allowed only an equal split, so every style gave the same answer. The starting limit per company is now 70% for 2 companies, 50% for 3, 35% for 4, 25% for 5 or 6, and 20% from 7. The user can still change it. The past test in section 4 did not use this change.

## 8. "What was checked?"

- **Automated tests:** ML service 17 new (limits, risk parity, ESG tilt, Keep, price breaks, whole shares within limits, no look-ahead in the backtest, bootstrap, endpoints) ; improving a saved portfolio 7 more (trades, money and limits kept, swaps, too-short history, outcome ranges, frontier, weak-share rules, endpoint) — 263 in total pass; backend 13 new — 115 pass; frontend 20 new — 111 pass. The production build works.
- **Browser, with real data,** at 1440 px and 390 px with beginner help on: build a mix, open the test, save, view the detail page, Overall and By business type suggestions, the list, and delete; then improve a saved portfolio, try a swap and undo it, choose the return goal (warning shown), save as new, and replace. No console errors, no failed requests, no sideways scrolling.
- **Found and fixed in the browser check:** whole shares bought with leftover cash could push a share past the user's limit (20.8% with a 20% limit); a hidden help pop-up made the page scroll sideways; uneven decimals ("54" next to "50.9").

## 9. "What is missing or limited?"

| Limit | Why |
|---|---|
| ESG-tilted is not in the past test | ESG scores exist for FY26 only. Using them in 2018 would be looking into the future |
| Survivorship bias | Only companies listed today are in the test |
| Taxes, and costs other than 0.2% a trade | Not modelled |
| Lowest risk trades a lot | 380% a year would cost more in practice |
| Covariance from 12 months | Calm years can make the next year look safer than it is |
| Tax on selling | Improving a portfolio can mean selling at a profit (capital gains tax). Not modelled; the page says taxes are not included |
| Past outcome ranges use today's shares | Hindsight and survivorship make them look better than anyone could have earned |
| No rebalancing alerts | The saved portfolio is followed, not managed |

## 10. Where things are

- **Pages:** `/portfolios/new` (Portfolio Optimizer), `/portfolios/suggested` (Suggested Portfolios, its own menu item), `/portfolios` (My Portfolios), `/portfolios/:id`
- **ML service:** `ml-service/src/portfolio/` (`optimizer.py`, `suggest.py`, `improve.py`, `evaluate.py`, `data.py`), `POST /ml/portfolio/optimize`, `/suggest`, `/improve`, `/track`
- **Backend:** `portfolio.service.js`, routes `/api/portfolios` (optimize, suggest, evaluation, list, create, detail, update, delete, `POST /:id/improve`)
- **Data:** `portfolios` (one per saved portfolio, private), test results in `modelevaluations` (module M9)
- **Command** (from `ml-service/`): `python -m src.portfolio.evaluate run`

This is a student project. The portfolios are ideas to research, not investment advice.
