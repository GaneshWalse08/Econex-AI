/**
 * Beginner explanations for every page and every card, in one place.
 *
 *  PAGE_INTROS[page]   → top of a page: what the page is for + how to use it.
 *  EXPLAINERS[section] → under a card title:
 *      what     one or two short sentences: what this shows            (always visible)
 *      example  a tiny real-life example                                (always visible)
 *      why      “Why should I care?”                                    (in “Learn more”)
 *      how      “How to read it”, step by step                          (in “Learn more”)
 *      careful  “Be careful”: what it does NOT tell you                 (in “Learn more”)
 *
 * Audience: someone who has never invested. Short sentences, everyday words, ₹ examples,
 * describe — never advise or predict. Later phases add their pages/cards here too.
 */

export const PAGE_INTROS = {
  assistant: {
    summary: 'Ask a question in your own words. The answer comes from ECONEX data and shows where every fact was found.',
    steps: [
      'Type a question, or press one of the examples. Name the company if it is about one, for example “How much debt does Tata Steel have?”',
      'Press a small number such as 1 in the answer to see the source behind that sentence.',
      'Ask a follow-up like “and its water use?”. The assistant remembers which company you meant.',
      'Press “Open this page in ECONEX” in a source to see the full page.',
    ],
    careful: 'It explains facts. It cannot tell you what to buy, and nobody can know future prices.',
  },
  investorProfile: {
    summary: 'A few questions about your goal, your money and your comfort with ups and downs. ECONEX uses your answers to suggest companies to look into.',
    steps: [
      'Open each step and choose an answer from every dropdown. The last step is optional.',
      'Press “Save my profile” to see your risk level. “Why this level?” shows how it was worked out.',
      'Then open Recommendations to see companies that match.',
    ],
    careful: 'Answer for your real situation, not the one you hope for. Your answers are saved in your ECONEX account, and you can delete them on this page.',
  },
  recommendations: {
    summary: 'Companies that match your investor profile, why each one fits, and what to check first.',
    steps: [
      'Click a company to open its full page. Press the star to save it to your watchlist.',
      'Open “Why it fits” under a company to see the reasons and what to check first.',
      'Everything else is optional: your limits, other ways of choosing, and how the methods were tested.',
    ],
    careful: 'A match means the company fits your answers. It does not predict the price, and nobody can promise a return.',
  },
  watchlist: {
    summary: 'Your own short list of companies you want to keep an eye on, with their latest price in one place.',
    steps: [
      'Add a stock in one of three ways: type its name in the “Add a stock” box here, press the ☆ star next to it in the Stock Explorer, or press “Add to watchlist” on its company page.',
      'Each row shows the latest closing price and how much it changed since the day before.',
      'Click a company to open its full page; press Remove to take it off your list.',
      'Adding a company is not a buy. ECONEX never buys or sells anything for you.',
    ],
  },
  esgSectors: {
    summary: 'How each type of business does on ESG: how many companies are rated, the typical (median) score, and the best and weakest company in each group.',
    steps: [
      'Median = the middle company: half the group scored higher, half lower.',
      'Companies are compared with their own type of business when it has at least 5 companies; smaller groups are compared with all companies. So a sector’s median says how its companies did against those peers.',
      'Click a company name to see why it scored that way.',
    ],
  },
  esgCompare: {
    summary: 'Put 2 to 4 companies side by side and compare their ESG scores, the three parts (E, S, G), how much they reported, and how their scores changed over the years.',
    steps: [
      'Type a company symbol (for example TCS) and press Add. Add at least two.',
      'Each column is one company. Higher bars are better on that part.',
      '“Reported” = how much of the information the company actually gave. A score built on less information deserves less trust.',
      'Click a company name to see every number behind its score.',
    ],
  },
  esgMethods: {
    summary: 'The ESG score depends on how much each item counts (its “weight”). This page scores every company three ways (our configured weights, equal weights, and weights worked out from the data with PCA) and shows how much the ranking changes.',
    steps: [
      'Agreement close to 1.00 means the three ways give almost the same order of companies.',
      '“Top-10 in common” = how many of the 10 best companies are the same under both methods.',
      'The PCA table shows which items the data-driven method leans on.',
      'The box at the end explains which method ECONEX uses and why.',
    ],
  },
  esgPrediction: {
    summary: 'Can a company’s ESG numbers be guessed from its financial data alone? Three models (linear regression, random forest, XGBoost) were tested fairly against simple rules. Where a model really works, it estimates figures for companies with no ESG report; where none works, the page says so.',
    steps: [
      'Start with “What can be predicted”: each ESG figure gets one of three results. Usable, rough guide, or not predictable.',
      'Open a figure in “How the models were tested” to see each model’s typical error and whether it beat the simple rules.',
      '“Estimates” lists companies with no BRSR report in ECONEX (or a gap in their report) and gives a likely range for each figure.',
      'Click a company to see what pushed its estimate up or down.',
    ],
    careful: 'An estimate is not a reported number. The range is wide on purpose: it shows how unsure the model is. Never treat an estimate as the company’s real footprint.',
  },
  greenwashing: {
    summary: 'Finds environmental claims in companies’ BRSR reports and checks them: is the claim specific (numbers, years), and do the company’s own reported figures move the way the claim says? The result is a list of claims worth a closer look, never a verdict.',
    steps: [
      'Type or paste a sentence in “Check a claim” to see how the models read it.',
      '“Companies” lists every analysed company. Those with figures that moved the other way from a claim come first.',
      'Click a company to read its claims, the checks against its reported figures, and supporting passages from its report.',
      '“How the models were tested” shows which model was chosen for each job and how well it scored on data it never saw.',
    ],
    careful: 'A flagged claim is a reason to read more closely, not proof that a company is greenwashing. Models make mistakes, and a company may explain a change elsewhere in its report.',
  },
  news: {
    summary: 'All the Indian and world business news ECONEX collects each day. An AI model reads each headline as good, bad or neutral for every business type (sector) it touches.',
    steps: [
      '“All news” lists every article, with a short summary when the source gives one. Filter by sector, mood, region or day, or search for a word.',
      'Click a sector name under an article to see all news for that sector.',
      'Further down: news about the companies ECONEX scores, a box to test your own headline, and how well the AI model did in tests.',
    ],
    careful: 'Good news does not mean prices will rise: the price may already include it. The model reads headlines only, not the whole article, and it can be wrong.',
  },
  newsImpact: {
    summary: 'Which business types (sectors) are in the news, whether that news is good or bad, and what their shares really did on the same days.',
    steps: [
      'Choose a period: the latest day, 5 or 20 trading days.',
      'Each sector shows how many headlines were good, neutral or bad, next to how its shares moved.',
      'Open a sector to read its headlines, see each day, and learn what usually moves it.',
    ],
    careful: 'News and prices moving together does not prove one caused the other. Often a headline only describes a move that has already happened.',
  },
  dashboard: {
    summary: 'This page tells you, in one screen, how the Indian share market did on its last trading day.',
    steps: [
      'Top boxes: India’s main market scores. Green ▲ means they went up, red ▼ means they went down.',
      'Top gainers / losers: the companies whose share price went up or down the most.',
      'Market breadth: did MOST companies go up, or only a few?',
      'Sector performance: which types of business (banks, IT, cars…) did well or badly.',
      'Click any company name to see its full page.',
    ],
  },
  marketOverview: {
    summary: 'A bigger picture of the market: all the main market scores, every type of business, and which shares were traded the most.',
    steps: [
      'First box: scores for the whole market. Second box: scores for each type of business.',
      'The bar chart shows which types of business went up (green, right) or down (red, left).',
      'The last two tables show the shares people traded the most today.',
    ],
  },
  movers: {
    summary: 'The 10 shares that went UP the most and the 10 that went DOWN the most since the previous trading day.',
    steps: [
      'Price = cost of one share now. Prev close = its price at the end of the previous day.',
      'Change = how much it moved between those two prices.',
      'Volume = how many shares were traded. More volume = more people involved.',
      'The small line on the right shows the last 6 weeks, so you can see if today’s move is unusual.',
    ],
    careful: 'A share that went up a lot today will not necessarily go up again tomorrow. Big moves often reverse.',
  },
  stockExplorer: {
    summary: 'A list of all 146 companies ECONEX follows. Search, filter and click to learn about any of them.',
    steps: [
      'Type a company name or short code (like “Reliance” or “TCS”) in the search box.',
      'Choose a type of business (sector) to see only those companies.',
      'Click a column title to sort. Example: click “Market cap” to see the biggest companies first.',
      'Click any company to open its page with charts and simple explanations.',
    ],
  },
  stockDetails: {
    summary: 'Everything about one company on one page, in the order most investors read it. Use the bar of links at the top to jump to any section.',
    steps: [
      'Overview: the price, 9 key numbers and what the company does. Tap ⓘ next to any number to see exactly how it is calculated. “Key points” opens the company’s business details from its own BRSR report.',
      'Share price: the chart. Technical details (RSI, MACD, risk) are folded away under the chart for those who want them.',
      'Pros & cons: automatic statements from fixed rules, each showing the rule it used.',
      'Peers: the same numbers for similar companies, side by side.',
      'Quarterly results, Profit & loss, Balance sheet, Cash flows, Ratios: the company’s results, newest on the right, in ₹ crore.',
      'Shareholding, Financial health and ESG: who owns it, our health score with every input shown, and its sustainability score.',
    ],
    careful: 'Everything here describes the PAST. It cannot tell you what the price will do next, and it is not advice to buy or sell.',
  },
  esgRankings: {
    summary: 'Compares companies on how they treat nature (E), people (S), and how honestly they are run (G), using the numbers they report every year to SEBI.',
    steps: [
      'The first box tells you how many companies have ESG data loaded so far. Companies without data are NOT scored as zero; they are simply not shown.',
      'Each row is one company. The ESG score is 0–100: 50 means about average for companies of its type.',
      'E, S and G are the three parts of the score. A company can be strong in one and weak in another.',
      '“Reported” shows how much of the information the company actually gave. Low % = the score rests on fewer numbers.',
      'Click a company to see every number behind its score and the report page it came from.',
      '“How the score is made” at the bottom lists every item and its weight.',
    ],
    careful: 'A high ESG score is about reported behaviour, not about share price. It is not advice to buy or sell.',
  },
  esgReliability: {
    summary: 'Shows how far you can TRUST each company’s ESG numbers: are they complete, recent, checked by an independent firm, and do they add up?',
    steps: [
      'Reliability is 0–100. High (75+) = numbers you can lean on. Low (below 50) = treat with caution.',
      'This is NOT the ESG score. A company can have great-looking numbers that nobody checked, or poor numbers that are very reliable.',
      'The list starts with the least reliable companies, so problems are easy to spot.',
      'Open a row to read each problem in plain words, such as “this number jumped 5 times since last year”.',
    ],
    careful: 'A warning means “please check”, not “the company is lying”. Many warnings have innocent reasons, such as a merger or a change in how something is counted.',
  },
  systemStatus: {
    summary: 'Shows whether every part of ECONEX is working.',
    steps: [
      '“Up” = working. “Down” = something needs attention.',
      'Redis is optional: without it, the app still works but automatic data updates are off.',
      'The model list shows the AI models on this computer. “production” = used in ECONEX; “experimental” and “research” = tested only.',
    ],
  },
  models: {
    summary: 'Which jobs ECONEX gives to AI models and methods, and how well each one did in a test.',
    steps: [
      'Read the first box: it tells you whether everything is fine today.',
      'On each card, compare the two bars: ECONEX and a simple way of doing the same job.',
      'Open “More details” to see how it was tested and where to be careful.',
    ],
    careful: 'Better than a simple method does not mean always right. Check important facts yourself.',
  },
  portfolioOptimizer: {
    summary: 'Choose some companies and an amount. ECONEX shows how many shares of each to hold, and you can save the result.',
    steps: [
      'Add at least 2 companies: search for them, or start from your recommendations or your watchlist.',
      'Enter how much money you want to use.',
      'Press “Build my portfolio”. Switch between Balanced, Calmest, Greener and Equal to compare, then save the one you like.',
    ],
    careful: 'The mixes are built from the last 12 months of prices. They describe risk, not future returns. ECONEX never buys or sells for you.',
  },
  improvePortfolio: {
    summary: 'See what you could change in your portfolio, why, and how it would look afterwards.',
    steps: [
      'Choose your portfolio and what you want, for example “Make it calmer”. The answer appears by itself.',
      'Compare the two circles: each slice is one company, and a bigger slice means more of your money. Then read what to sell and buy and why.',
      'Save it as a new portfolio, or replace the old one.',
    ],
    careful: 'Nothing is bought or sold. The numbers come from past prices, and the past results of shares you already chose look better than they really were (hindsight).',
  },
  myPortfolios: {
    summary: 'The portfolios you saved, what they are worth today and how they have done since you saved them, next to the NIFTY 50.',
    steps: [
      'Click a portfolio to see its shares and how its value has moved since you saved it.',
      'Use “Create a portfolio yourself” to enter shares you own or want to follow.',
      'Rename, change or delete a portfolio from its page.',
    ],
    careful: 'These are records, not real holdings: nothing is bought or sold. Past results do not predict future ones.',
  },
  suggestedPortfolios: {
    summary: 'Ready-made portfolios, each with its own idea: greener, calmer, more past return, and so on. Open one, enter an amount, and see how your money is divided.',
    steps: [
      'Click a portfolio that fits you. The circle shows which part of the money each company gets.',
      'Enter how much money you have and press “Divide my money”. You see the ₹ and the number of shares for each company.',
      'Save it as your own portfolio if you want to follow it.',
    ],
    careful: 'A suggestion is a starting point for your own research, not investment advice. ECONEX is a student project, not a registered adviser.',
  },
  settings: {
    summary: 'Your account details and how the app explains things to you.',
    steps: ['Use “Beginner explanations” to show or hide the help boxes on every page.'],
  },
};

export const EXPLAINERS = {
  assistantChat: {
    what: 'You can ask about a company, compare companies, look for companies, ask what a word means, or ask about your own portfolio.',
    example: '“Compare TCS and Infosys” shows their ESG scores, profits and debt side by side.',
    careful: 'It knows only what ECONEX has collected: 146 large Indian companies. If something is missing, it says so.',
  },
  assistantHow: {
    what: 'The AI is used like a writer, not like a calculator. ECONEX finds the facts; the AI only puts them into simple words.',
    why: 'AI chatbots sometimes invent numbers that sound right. Checking each number against its source stops most of that.',
    careful: 'The check reads figures such as 48.7%. It cannot catch every mistake, for example a number written as a word. Look at the sources for anything important.',
  },
  assistantTests: {
    what: 'Results of testing the assistant on questions with known answers.',
    careful: 'Test questions are never exactly like real ones, so expect it to misunderstand you sometimes. Saying it in other words usually helps.',
  },
  // ── Portfolios (Module 9) ──
  portfolioCompare: {
    what: 'Four ways to split the same money over the same shares, side by side. All numbers come from past prices.',
    example: 'If “Calmest” shows 12% ups and downs and “Equal” 16%, the first moved less in the past year.',
    how: ['Pick the mix that suits you with the big buttons near the top of the page.', 'Lower ups and downs usually also means lower returns in good years.'],
    careful: 'None of these numbers is a promise. A calm past year can be followed by a rough one.',
  },
  portfolioHoldings: {
    what: 'How many whole shares of each company to buy for this mix, at the latest closing price, and the cash left over.',
    example: '12 shares of a ₹2,500 share = ₹30,000, which is 30% of ₹1,00,000.',
  },
  portfolioMarket: {
    what: 'What “current market conditions” means here: the 12 months of prices the risk was measured from, how bumpy the market was, and how much these shares moved together.',
    careful: 'Conditions change. Rebuild the portfolio from time to time to use newer prices.',
  },
  portfolioTests: {
    what: 'What would have happened if each method had rebuilt its portfolio every month since 2018, using only what was known at the time.',
    example: 'If “Lowest risk” had smaller ups and downs than the equal split in every 3-year period, its calmness is not just luck.',
    careful: 'The test uses today’s list of companies, which flatters every result. Compare the rows with each other, not with a bank deposit.',
  },
  portfolioTrack: {
    what: 'The value of this portfolio on every trading day since you saved it, next to the same money in the NIFTY 50.',
    example: '₹1,00,000 that became ₹1,04,000 while the NIFTY 50 line reached ₹1,02,000 did 2% better than the market in that time.',
    careful: 'This line includes dividends; the value at the top uses today’s prices only, so the two can differ a little.',
  },
  improveBeforeAfter: {
    what: 'Your portfolio today next to the suggested mix: money per business type, and the past facts about each.',
    example: 'If ups and downs fall from 18% to 15% a year, the new mix moved less in the last 12 months. It does not mean it will earn more.',
  },
  improveTrades: {
    what: 'The whole shares to sell and to buy to get from today’s mix to the new one, at the latest closing prices.',
    example: 'Sell 14 shares of a ₹2,400 share (about ₹33,600) and use the money to buy smaller amounts of seven others.',
    careful: 'Trading costs and taxes are real. The cost shown assumes 0.2% per trade; selling shares at a profit can also mean capital gains tax.',
  },
  improveWeak: {
    what: 'Shares that break one of three fixed rules, with better-ranked shares of the same business type you could try instead.',
    how: [
      'Risk-heavy: it carries at least 1.5 times as much of the risk as of the money (and at least 10% of the risk).',
      'Too big: it holds more of the money than your limit per stock.',
      'Ranked low: it is in the bottom third of the Recommendations ranking for your profile, or the ranking leaves it out.',
    ],
    careful: 'The ranking scores fit (ESG, finances, value, calm prices), not future returns. A flag is a reason to look, not a reason to sell.',
  },
  improveOutcomes: {
    what: 'What the money would have become over every past 1, 3 and 5-year period, for today’s mix, the new mix and the NIFTY 50.',
    example: '“Typical ₹1,20,000, from ₹90,000 to ₹1,60,000” over 1 year means half of the past 1-year periods ended above ₹1,20,000, the worst at ₹90,000 and the best at ₹1,60,000.',
    careful: 'These are today’s shares looked at backwards. Shares that rose a lot are easy to choose afterwards, so these ranges look better than anyone could have earned. They are not a forecast.',
  },
  improveFrontier: {
    what: 'Each dot is a mix of these shares: how bumpy it was (across) and its past return (up). The line is the calmest mix for each level of past return.',
    example: 'A dot far to the right of the line took more risk than it needed for the return it had.',
    careful: 'Past returns of the last 3 years only. The line will look different next year.',
  },
  // ── Dashboard / market ───────────────────────────────────────────────────────
  keyIndices: {
    what: 'These are India’s main market scores. Each one is like an average of many companies’ share prices, so it tells you if the market as a whole went up or down.',
    example: 'If NIFTY 50 shows ▲ +0.8%, India’s 50 biggest companies together became about 0.8% more valuable than at the previous close.',
    why: 'Instead of checking hundreds of shares, you can look at one number to know if it was a good or bad day for the market.',
    how: [
      'The big number is the score itself; the coloured line below is what matters: how much it changed.',
      'Green ▲ = up, red ▼ = down.',
      'A change of less than 1% is a normal day. 2–3% or more in one day is a big day (rule of thumb).',
    ],
  },
  broadIndices: {
    what: 'These scores cover many companies from all types of business, so they show how the whole market did.',
    example: 'NIFTY 50 = India’s 50 biggest companies. NIFTY 500 = the 500 biggest. Midcap 50 = 50 medium-sized companies. India VIX = how nervous investors are.',
    why: 'Comparing them tells you WHO did well. If NIFTY 50 went up but Midcap went down, big companies did better than medium ones.',
    how: [
      'Green ▲ = the score went up since the previous day. Red ▼ = it went down.',
      'India VIX is different: it does not track prices. A higher VIX means investors expect bigger ups and downs.',
    ],
  },
  sectorIndices: {
    what: 'A “sector” is a type of business. Each box shows how one type of business did today: banks, IT (software), cars, medicines, and so on.',
    example: 'If NIFTY Bank is ▲ +1% and NIFTY IT is ▼ −0.9%, bank shares had a good day while software company shares had a bad day.',
    why: 'Different businesses react to different news. Banks care about interest rates; IT companies care about the US economy. This shows which businesses investors liked today.',
    how: [
      'Compare each box with NIFTY 50 (the whole market). Bigger % = that business type did better than the market.',
      'One type of business can fall even on a day when the whole market rises.',
    ],
    careful: 'These are official NSE scores. The bar chart further down uses ECONEX’s own company list, so the numbers can be a little different.',
  },
  breadth: {
    what: 'We count how many of our 146 companies went up and how many went down today.',
    example: '85 up and 61 down means more companies rose than fell: a fairly good day for most shares, not just a few.',
    why: 'The market score can rise because of just a few giant companies. Counting tells you if most companies really went up.',
    how: [
      'Green part of the bar = companies that went up. Red part = companies that went down.',
      'Ratio above 1 = more went up than down. Below 1 = more went down.',
    ],
  },
  volatility: {
    what: '“Volatility” means how much prices jump up and down. A calm market moves in small steps; a nervous market makes big jumps both ways.',
    example: 'India VIX at 14 is calm. At 25 it means investors are worried and expect big swings.',
    why: 'In a jumpy market, the value of shares you own can change a lot in a few days. Knowing this helps you understand the risk right now.',
    how: [
      'India VIX: below about 15 = calm, 15–20 = normal, above 20 = nervous (rule of thumb).',
      'Realised volatility: how much NIFTY 50 actually jumped around in the last 20 trading days.',
    ],
    careful: 'A high VIX means bigger moves are expected, but NOT whether prices will go up or down.',
  },
  gainers: {
    what: 'The companies whose share price went UP the most since the previous trading day.',
    example: '+4.8% means a share that cost ₹100 yesterday now costs about ₹104.80.',
    why: 'Big moves usually have a reason: good results, news, or the whole business type doing well. It is a good place to start exploring.',
    how: [
      'Change % = how much the price moved compared with the previous day’s closing price.',
      'Volume shows how many shares were traded. A big rise with big volume means many buyers.',
      'Click the company to see its longer history.',
    ],
    careful: 'Today’s biggest gainer is not more likely to go up again tomorrow.',
  },
  losers: {
    what: 'The companies whose share price went DOWN the most since the previous trading day.',
    example: '−15% means a share that cost ₹100 yesterday now costs about ₹85.',
    why: 'Big falls often follow bad news or disappointing results. It helps you notice problems in companies you follow.',
    how: [
      'The red ▼ number is how much the price fell compared with the previous day.',
      'A big fall with big volume means many people were selling.',
    ],
    careful: 'A share that fell is not automatically “cheap”. The reason for the fall matters.',
  },
  mostActiveVolume: {
    what: 'The shares that were bought and sold in the largest NUMBERS today.',
    example: '5 Cr would mean about 5 crore (5,00,00,000) shares changed hands today.',
    why: 'It shows where people’s attention was. Cheap shares are naturally traded in bigger numbers, so also look at the “by value” table.',
  },
  mostActiveValue: {
    what: 'The shares where the most MONEY was spent today (price × number of shares traded).',
    example: '₹500 Cr would mean shares worth about ₹500 crore were bought and sold today.',
    why: 'This shows where the big money moved. It is fairer than counting shares, because expensive shares trade in smaller numbers.',
  },
  sectorPerformance: {
    what: 'Each bar is one type of business. It shows the average change of the ECONEX companies in that business today.',
    example: 'Automobile +2.1% means car and bike companies went up about 2.1% on average today.',
    why: 'You can see at a glance which kinds of businesses had a good day and which had a bad day.',
    how: [
      'Green bar to the right = that business type went up. Red bar to the left = it went down.',
      'Longer bar = bigger move.',
      'Hover a bar to see how many companies in it rose or fell.',
    ],
    careful: 'Some groups have only a few companies, so one big move can change the average a lot.',
  },
  bestWorstSectors: {
    what: 'The 3 types of business that did best today and the 3 that did worst.',
  },

  // ── Stock explorer ───────────────────────────────────────────────────────────
  stockTable: {
    what: 'All 146 companies with today’s share price, change, trading and size.',
    example: 'Market cap ₹17 L Cr means the whole company is valued at about ₹17 lakh crore.',
    how: [
      'Click a column title to sort; click again to flip the order.',
      'Hover or tap an underlined column title to see what it means.',
    ],
  },

  // ── Stock details ────────────────────────────────────────────────────────────
  quoteHeader: {
    what: 'The big number is the price of ONE share now. The coloured line below shows how much it changed since the previous trading day.',
    example: '₹500.00 ▲ +10.00 (+2.04%) would mean one share costs ₹500, which is ₹10 more than at the previous close.',
  },
  priceChart: {
    what: 'The line is the share price at the end of each trading day; the light bars behind it are how many shares were traded that day. Use the buttons to choose how far back to look, and the tick boxes under the chart to add the 50- and 200-day averages.',
    example: '▲ +50% with 8.4% CAGR on 5Yr = the price rose 50% in five years, which is like growing 8.4% every year.',
  },
  rsiChart: {
    what: 'RSI is a 0–100 score of how fast the price has been moving lately.',
    how: ['Above the top dashed line (70) = it rose very fast recently. Below the bottom dashed line (30) = it fell very fast. In between = normal speed.'],
    careful: 'A high RSI does not mean the price must fall soon. Prices can keep rising fast for a long time.',
  },
  macdChart: {
    what: 'MACD shows whether the price has recently been picking up speed or slowing down.',
    how: ['Blue line above the orange line (green bars) = the price has been gaining speed upward. Blue below orange (red bars) = the upward push has been fading.'],
  },
  drawdownChart: {
    what: 'How far the price was below its best price so far, on each day.',
    how: ['0% = at its best price. −20% = 20% below its best price. A long, deep red area means owners of this share went through a big fall.'],
  },
  performance: {
    what: 'How much money you would have made or lost if you had bought this share at different times in the past and held it until today.',
    example: '1Y +10% means ₹10,000 invested one year ago would be about ₹11,000 today. Dividends (cash paid by the company) are included.',
    how: [
      '1W = 1 week, 1M = 1 month, 3M = 3 months, 6M = 6 months, 1Y = 1 year, 3Y = 3 years, 5Y = 5 years, MAX = since the first price in our data.',
      'Green ▲ = money grew. Red ▼ = money shrank.',
      'For 1 year or more, the “a year” line is the average yearly growth (CAGR).',
      '“₹10,000 →” shows what ₹10,000 invested at the start of that period would be worth today.',
    ],
    careful: 'Past results do not promise future results.',
  },
  signals: {
    what: 'The chart tools’ latest readings, written as plain sentences.',
    careful: 'These describe what is happening now. They are NOT buy or sell signals and NOT predictions.',
  },
  risk: {
    what: 'How bumpy the price has been, how far it has fallen from its best, and price levels it has reacted to before.',
    example: 'Max drawdown −27% (1Y) means that at its worst point in the last year, the share was 27% below its earlier high: ₹10,000 would have dropped to ₹7,300.',
    why: 'Two shares can give the same return while one is a calm ride and the other a roller-coaster. These numbers show which kind this is.',
    how: [
      'Volatility: bigger % = bigger daily jumps up and down.',
      'Average daily move: roughly how many rupees the price moves in a normal day.',
      'Support = a recent “floor” price; resistance = a recent “ceiling” price. Both are rough guesses from past prices. The % shows how far each is from today’s price.',
    ],
    careful: 'All of these describe the past. A share that was calm can become bumpy, and a support level can break.',
  },
  priceRanges: {
    what: 'The lowest and highest price of the share today and over past periods, with the day each happened.',
    example: 'Past 52 weeks: low ₹1,000 (Mar 2026), high ₹1,600 (Jul 2026), today ₹1,300 = today’s price is about halfway between them and 19% below the high.',
    why: 'It shows quickly whether the share is near its recent top, its recent bottom, or somewhere in between.',
    how: [
      'The white dot on each line is today’s price. Left end = the period’s low, right end = its high.',
      '“vs high” is how far today’s price is below that period’s highest price.',
    ],
    careful: 'Being near a low does not mean the price will bounce, and being near a high does not mean it will fall.',
  },
  keyStats: {
    what: 'The company’s main money numbers: how big it is, how much it sells, how much profit it makes, and how much it has borrowed.',
    example: 'Net income ₹1,000 Cr would mean the company made ₹1,000 crore of profit in the last 12 months.',
    why: 'The share price shows what people pay for the company. These numbers show what the business actually earns and owes.',
    how: [
      'Hover or tap any underlined name for a simple explanation.',
      'Compare with companies of the SAME type: a normal P/E for a bank is different from a normal P/E for a software company.',
      '“—” means the data provider has no number for this company.',
    ],
    careful: 'These numbers are calculated by Yahoo Finance over the last 12 months. ECONEX’s own year-by-year calculations are in “Financial health” below.',
  },
  financialHealth: {
    what: 'ECONEX’s own calculations from the company’s yearly results: is it profitable, is it safe from too much debt, is it growing, and is the share price reasonable for what it earns?',
    example: 'A financial health score of 70 means the company looks healthier than most similar companies on these four things. 50 is about average.',
    why: 'Price charts show what people pay. These numbers show how strong the business underneath is.',
    how: [
      'The score compares the company with companies of the SAME type (banks with banks, IT with IT), because “normal” is different in each industry.',
      'Each of the four parts says “better than peers”, “about average” or “weaker than peers”.',
      '“How this score is calculated” lists every number used, the median of the peer group it was compared with, and how far above or below it sits.',
      '“Not meaningful for banks, lenders and insurers” means the number does not make sense for them (their “debt” is mostly customers’ deposits or policy money).',
    ],
    careful: 'Built from yearly results published on Yahoo Finance (all group companies added together). Check the annual report before relying on a number. A good score is not a promise of good returns.',
  },
  quarterlyResults: {
    what: 'The company’s results for each 3-month period (a quarter), oldest on the left, newest on the right.',
    example: 'Sales ₹2,50,000 Cr in Sep 2026 vs ₹2,30,000 Cr in Sep 2025 = sales grew about 9% in a year.',
    why: 'Quarters show changes sooner than yearly results.',
    how: [
      'Compare a quarter with the SAME quarter last year (Sep with Sep), because many businesses are seasonal.',
      'Operating profit = sales − all running costs (after depreciation). OPM = operating profit as a % of sales.',
      'Tap ⓘ beside any row name to see its formula.',
    ],
    careful: 'Our data source gives only the last ~5 quarters, and sometimes skips one. A gap is shown as a missing column, never filled in.',
  },
  profitLoss: {
    what: 'The yearly “earnings statement”: how much the company sold, what it spent, and what was left as profit.',
    example: 'Sales ₹100 − expenses ₹85 = operating profit ₹15. Add other income, subtract interest and depreciation, and you get profit before tax.',
    why: 'Profit is what eventually pays dividends and makes a business worth more.',
    how: [
      'Read top to bottom: sales → operating profit → profit before tax → tax → net profit → profit per share (EPS).',
      'TTM = the last 12 months (four quarters added together), shown only when the four quarters are back-to-back.',
      'The growth boxes below show yearly growth rates (CAGR) over 3 years and the latest year.',
    ],
    careful: 'Net profit is the shareholders’ part, after the share belonging to minority owners of subsidiaries. One-off gains can make a single year look better than usual.',
  },
  balanceSheet: {
    what: 'A snapshot, at the year end, of what the company OWNS (assets) and how that was paid for (owners’ money + borrowings + other dues).',
    example: 'A shop owns stock and a building worth ₹10 lakh: ₹6 lakh is the owner’s money, ₹3 lakh a bank loan, ₹1 lakh unpaid bills. Both sides add up to ₹10 lakh.',
    why: 'It shows how much the company has borrowed and what it has built.',
    how: [
      'Top half (liabilities) and bottom half (assets) always add up to the same total.',
      'Rising borrowings with flat profits is something to look into.',
      'CWIP = projects being built that are not earning yet.',
    ],
    careful: '“Other assets” and “Other liabilities” are the remaining amounts so the totals match the company’s own total.',
  },
  cashFlows: {
    what: 'Real cash coming in and going out during the year, split into running the business, investing and financing.',
    example: 'A company shows ₹100 Cr profit but only ₹40 Cr cash came in from operations = customers have not paid yet.',
    why: 'Profit can be shaped by accounting choices; cash is harder to fake.',
    how: [
      'Operating cash flow should be positive and close to operating profit + depreciation (EBITDA).',
      'Investing is usually negative (buying machines, building plants). Free cash flow = operating cash − capex.',
      'Financing = borrowing, repaying, dividends paid.',
    ],
    careful: 'One year of negative free cash flow is normal during heavy building. Look at several years together.',
  },
  ratiosTable: {
    what: 'How efficiently the company uses its money, year by year.',
    example: 'Debtor days 20 = customers pay, on average, 20 days after buying.',
    why: 'Fewer days tied up in stock and unpaid bills means cash comes back faster.',
    how: [
      'Debtor days: how long customers take to pay. Inventory days: how long goods sit before being sold. Payable days: how long the company takes to pay its suppliers.',
      'Cash conversion cycle = debtor + inventory − payable days. Lower is better.',
      'ROE and ROCE: profit earned for each ₹100 of owners’ money / total money used.',
    ],
    careful: 'Days ratios are not meaningful for banks, lenders and insurers, so they are left blank for them.',
  },
  shareholding: {
    what: 'Who owns the company’s shares: the founders/promoter group (insiders), big institutions such as mutual funds and foreign investors, and everyone else.',
    example: 'Insiders 50% = the founding family/group owns half the company.',
    why: 'A steady, large promoter holding usually means the owners have their own money at stake.',
    how: [
      'Insiders is the closest available figure to the promoter holding.',
      'Institutions = mutual funds, insurers, foreign and domestic funds together.',
      'Public & others = whatever is left (100% − insiders − institutions).',
    ],
    careful: 'This is one snapshot from our data source. The exact promoter / FII / DII / public split and its quarter-by-quarter history come from the shareholding-pattern filings on the stock exchange, which are not loaded yet.',
  },
  prosCons: {
    what: 'Plain statements about this company’s strengths and weaknesses, made by fixed rules applied to its own numbers. No opinion, no AI guesswork.',
    example: 'Rule: “ROE averaged 18% or more over 3 years” → pro. A company whose 3-year ROE is 9%, below 10%, gets a con.',
    why: 'It points you to the numbers worth checking first.',
    how: [
      'Each line shows the rule and the actual number, so you can check it yourself.',
      'Only rules that are clearly met appear. A company in the middle on a rule gets no line for it.',
      'Banks and lenders skip the debt and ROCE rules, which do not fit their business.',
    ],
    careful: 'Rules look at the past few years only. A con is not a reason to sell and a pro is not a reason to buy.',
  },
  peers: {
    what: 'The same key numbers for this company and similar companies (same sector), side by side, largest first.',
    example: 'P/E 21 vs a sector median of 9 = buyers pay much more for each ₹1 of this company’s profit than for a typical peer.',
    why: 'A number means little on its own. “Is 15% ROE good?” depends on what similar companies earn.',
    how: [
      'This company’s row is highlighted. The median row is the middle value of the group.',
      'Quarterly growth compares the latest quarter with the same quarter a year earlier.',
      'Click a company name to open its page.',
    ],
    careful: 'Peers are the companies in the ECONEX universe (Nifty 100 and a few more) with the same sector label, not every listed company.',
  },
  esgCompany: {
    what: 'How this company reports on nature (E), people (S) and how it is run (G), compared with similar companies, plus how much you can trust those numbers.',
    example: 'An E score of 70 means its environment numbers were better than about 70% of similar companies.',
    why: 'Many investors want to know whether a company pollutes less, keeps workers safe and is run honestly, not only whether it makes money.',
    how: [
      'The big number is the ESG score (0–100). 50 = about average for its group.',
      'The three bars show E, S and G separately.',
      '“Reported” is how much of the information the company gave; “confidence” is how far you can lean on the score.',
      '“Best and weakest items” lists the numbers that helped or hurt the score most.',
    ],
    careful: 'The score only uses what the company reported. It does not include news about the company.',
  },
  esgTable: {
    what: 'Every company with ESG data, ranked by its ESG score. Companies of the same type are compared with each other.',
    example: 'ESG 72 with E 80, S 60, G 75 = strong on environment, average on people, good on how it is run.',
    how: [
      'Click a column title to sort.',
      'Grey “Not rated” rows reported too little to score fairly. They are listed so you can see who is missing.',
      'The reliability badge (High / Medium / Low) tells you how far to trust the numbers.',
    ],
    careful: 'The score compares companies with each other. It does not measure “good” in an absolute sense.',
  },
  esgWeighting: {
    what: 'Choose how the list is ordered: by our configured weights (the official ECONEX score), by equal weights, or by weights worked out from the data (PCA).',
    example: 'If a company is 5th with our weights and 9th with equal weights, its rank depends partly on how much each item counts.',
    careful: 'The rank number (#) and the ESG score always stay the official configured-weight ones. The other two are shown only for comparison.',
  },
  esgSectors: {
    what: 'One row per type of business: how many companies have data, how many are rated, the middle (median) score, and the best and weakest rated company.',
    example: 'IT · 13 companies · 12 rated · median 52 means a typical IT company scores about average compared with other IT companies.',
    careful: 'Large sectors (5 or more companies) are compared within themselves, so their medians stay near 50. Small sectors are compared with all companies, so their medians can be far from 50. This table is not a fair way to say one sector is “greener” than another.',
  },
  esgCompare: {
    what: 'The latest ESG scores of the companies you picked, side by side.',
    example: 'TCS E 70 vs INFY E 64: on environment items, TCS did better than INFY compared with other IT companies.',
    careful: 'Companies from different sectors are each compared with their own sector, so their scores show “how good for its type”, not a direct head-to-head.',
  },
  esgTrend: {
    what: 'How the Environment and Social scores changed from the previous year to the latest year, shown only when both years are built from the same items.',
    example: 'E 41 → 48 means the company moved up compared with the same group of companies.',
    how: [
      'The earlier year comes from the previous-year column printed inside the latest BRSR report. No separate older report was loaded.',
      'Governance items and headcount-based items (women in the workforce, deaths per 10,000 people) are printed only for the current year. So the earlier year has no overall ESG score, and its Social score rests on fewer items: it is marked “not comparable”.',
    ],
    careful: 'The earlier year’s turnover is not printed in the report, so per-₹-crore items for that year use an estimate (this year’s turnover scaled by the change in yearly revenue). It is labelled wherever it is used.',
  },
  esgMethodAgreement: {
    what: 'How similar the company rankings are under each pair of methods.',
    example: 'Rank agreement 0.98 and 7 of the top 10 in common: the methods mostly agree, but a few companies near the top swap places.',
    how: [
      'Rank agreement (Spearman) runs from −1 to 1. 1 = exactly the same order, 0 = no relation.',
      'Average rank move = how many places a company moves on average when you switch methods.',
    ],
  },
  esgPca: {
    what: 'PCA (principal component analysis) finds the patterns in which items tend to move together, and gives more weight to items that are part of strong patterns.',
    example: 'If energy use and emissions always rise together, PCA treats them as one strong pattern and weights both higher.',
    careful: 'PCA rewards items that move together, not items that matter most. A rare but serious item like fatal accidents can end up with little weight.',
  },
  esgCoverage: {
    what: 'How many of the companies in ECONEX have their yearly BRSR sustainability report loaded so far.',
    example: '30 of 146 means 30 companies can be compared; the other 116 have no ESG data here yet.',
    careful: 'Companies without data are not scored as zero. They are simply left out until their report is loaded.',
  },
  esgMethodology: {
    what: 'The full recipe behind the ESG score: every item we look at, which way is better, and how much it counts.',
    how: [
      'Each item is first compared with similar companies (a percentile from 0 to 100).',
      'Items are combined into E, S and G using the weights shown.',
      'If a company reported only part of the items, its score is pulled toward the typical score of its group.',
      'Finally, ESG = 35% E + 30% S + 35% G.',
    ],
    careful: 'These weights are ECONEX’s documented research choices, not an official standard. Changing them changes the ranking, so every score records the methodology version it used.',
  },
  reliabilityTable: {
    what: 'Every company with ESG data, from the least to the most reliable data.',
    example: 'Reliability 45 (Low): the report is old, nobody independent checked it, and some numbers do not add up.',
    how: [
      'Each column is one check, scored 0–100. “—” means that check could not be done (for example, no previous year to compare with).',
      'Open a row to read the problems found.',
    ],
    careful: 'Reliability is about the DATA, not the company’s behaviour. It is never mixed into the ESG score.',
  },
  m4Verdicts: {
    what: 'For each ESG figure: could any model guess it from a company’s financial data better than a simple rule? Only figures where a model clearly won get model estimates.',
    example: 'Energy use: the linear model was typically off by ×3.3, the simple “typical value for the sector” rule by ×4.0, and it won in all 5 test rounds, so energy estimates come from the model.',
    why: 'Many tools show a prediction for everything. ECONEX shows one only when testing proves it is better than a simple guess.',
    how: [
      'Usable = a model beat both simple rules clearly (p below 0.05 and in at least 4 of 5 test rounds).',
      'Rough guide = no model won, but the typical value for the company’s sector is still more informative than nothing.',
      'Not predictable = nothing beat “give every company the same middle value”, so no company-specific estimate is shown.',
    ],
    careful: 'The ESG scores themselves (overall, E, S, G) turned out not to be predictable from financial data. That is a real finding, not a bug: how responsibly a company behaves is not visible in its accounts.',
  },
  m4Models: {
    what: 'Every model was tested on companies it had never seen (5-fold cross-validation, repeated 5 times). This table shows how big its typical mistake was and whether it beat the two simple rules.',
    example: 'MAE 0.52 on energy (log scale) means estimates were usually within about ×3.3 of the true reported value.',
    how: [
      'The first two rows are simple rules (baselines). A model is only worth using if it beats both.',
      'Typical error (MAE): smaller is better. For footprints it is also shown as “off by ×…”.',
      'R²: share of differences between companies explained; 0 means no better than the average.',
      '“Better than simple rules?” uses a Wilcoxon test: p below 0.05 means the win is unlikely to be luck.',
    ],
    careful: 'With about 110 companies, small differences between models are often luck. That is why a significance test is required, not just a lower number.',
  },
  m4Importance: {
    what: 'Which inputs the chosen model relies on most: if we scramble one input, how much worse do the estimates get?',
    example: '“Fixed assets ÷ total assets” first means companies with lots of plants and machinery tend to use much more energy, which makes sense.',
    careful: 'Important does not mean “causes”. It means the model uses it to tell companies apart.',
  },
  m4Estimates: {
    what: 'Estimated footprints for companies that have no BRSR report in ECONEX, or whose report leaves a figure out. Each estimate has a likely range.',
    example: 'Estimated energy 1.0 lakh GJ, likely range 15 thousand to 7.1 lakh GJ: the real value could easily be anywhere in that range.',
    how: [
      'Method = which model made the estimate. “Sector median” means the typical value of similar companies, not a model.',
      'The range comes from past test mistakes: 8 of 10 real values fell inside a range this wide.',
      'Click a row to see what pushed the estimate up or down.',
    ],
    careful: 'Estimates are never mixed into ESG scores or rankings. Real reported numbers always win.',
  },
  m4Checks: {
    what: 'How the model did on companies that DO report: what it guessed while the company was hidden, next to what the company actually reported.',
    example: 'Guessed 35 lakh GJ, reported 18.8 lakh GJ: off by a factor of 1.9.',
  },
  gwCheck: {
    what: 'Type or paste a sentence. The models say whether it is an environmental claim, how specific it is, and (if you pick a company) whether that company’s reported figures back it up.',
    example: '“We reduced our Scope 1 emissions by 18% versus FY22” is a specific claim: it has a number and a baseline year.',
    careful: 'This is a reading aid. The models learned from company-report sentences: they read report-style text well, but did poorly on tweets and ad-style text in testing. A model can misread a sentence; always read the evidence yourself.',
  },
  gwCompanies: {
    what: 'Every company whose BRSR report was scanned, with how many environmental claims were found and how many deserve a closer look.',
    example: '40 claims, 75% specific, 2 checks where figures moved the other way: start with those 2.',
    how: [
      'Specific = has a number, a target year, a baseline or outside assurance.',
      '“Figures moved the other way” = the claim says something fell, but the company’s own reported total rose (or the reverse).',
      'To review = at least 2 points: figures moved the other way (3 points), vague wording (1) and the wording model’s flag (1). One weak signal alone is not enough.',
      'Companies are ordered by those mismatches first, then by claims to review.',
    ],
    careful: 'More claims to review does not mean a worse company. A company that writes more about the environment simply has more sentences to check.',
  },
  gwClaims: {
    what: 'The company’s environmental claims, most worth reviewing first, each with the reasons it was flagged and passages from the same report that may support or contradict it.',
    how: [
      'Signals: number, target year, baseline year and assurance each make a claim easier to check.',
      'Data check: compares the claim’s direction with the figure the company reported for this year and last year. Only sentences that report a change (“we reduced…”) are checked; aims and practices (“we aim to reduce…”) are shown for context.',
      '“Rose less than revenue” means the total went up but the business grew faster, so the figure fell per rupee earned.',
    ],
    careful: 'Passages are found by search, so some may be only loosely related.',
  },
  gwModels: {
    what: 'Three jobs, each with several models tested on data they never saw: spotting environmental claims, judging greenwashing-style wording, and finding supporting passages.',
    example: 'Claim detection: DistilBERT F1 0.85 vs 0.73 for the simple word-count model, and McNemar p below 0.05, so the gain is not luck.',
    how: [
      'Keyword rows are simple rules to beat.',
      'F1 (0 to 1) balances “flagged sentences that were right” and “claims that were found”.',
      'nDCG@10 (0 to 1) scores how high the right passages appear in search results.',
      'The chosen model is marked; it was picked on validation data, before looking at the test results.',
    ],
    careful: 'The greenwashing model learned from 620 news-style claims that an AI model wrote and labelled from real reports and news articles. On report sentences it is a weak signal, which is why it never decides anything on its own.',
  },
  newsLive: {
    what: 'Whether the news on this page is current, when headlines last arrived, and whether anything had to be left out.',
    how: [
      'ECONEX asks its news service for new Indian market headlines every 2 hours from 7 am to 9 pm. If a run cannot fetch everything, the next one continues where it stopped.',
      'ECONEX checks itself which company each article is about. It does not trust the news service’s company labels, because they are often wrong.',
    ],
    example: 'In testing, the service labelled a GST guide as Infosys news. ECONEX did not link it, because the article text it received never names Infosys.',
    careful: 'No headline for a company does not mean nothing happened. It may only mean ECONEX did not find it.',
  },
  profileGoal: {
    what: 'Your goal decides which strengths count most when companies are ranked.',
    example: 'For regular income, dividends count most. For growth, rising sales and profit count most.',
  },
  profileCapacity: {
    what: 'How much loss your situation could absorb. Time and savings help, because you would not be forced to sell after a fall.',
    example: 'Someone who needs the money for college fees next year can take less risk than someone saving for 15 years.',
  },
  profileWillingness: {
    what: 'How you feel about losses. If a fall would make you sell in panic, a calmer choice suits you better.',
    example: 'A 20% fall turns ₹10,000 into ₹8,000. Getting back to ₹10,000 then needs a 25% rise.',
  },
  profileEsg: {
    what: 'How much ESG counts: how a company treats the environment and people, and how well it is run.',
    how: [
      '“Very important” gives ESG 40% of the weight, “Quite important” 25% and “A little” 10%. Choosing preferred business types lowers these slightly.',
      'A minimum ESG score removes every company below it, and every company without a score.',
    ],
    careful: 'ECONEX has ESG scores for 115 of its 146 companies.',
  },
  profileSectors: {
    what: 'The amount leaves out companies whose single share costs more than you want to invest. Business types you avoid never appear in the Hybrid and Rules lists.',
    example: 'With ₹5,000 you cannot buy one share that costs ₹9,000.',
    careful: 'Preferring only one business type puts all your eggs in one basket.',
  },
  riskLevel: {
    what: 'Cautious, Balanced or Adventurous. It decides how bumpy a share’s price may be.',
    how: [
      'ECONEX adds fixed points for your answers: one score for the risk you can take and one for the risk you want.',
      'The lower score counts: 65 or more is Adventurous, 35 to 64 is Balanced, below 35 is Cautious.',
      'If you need the money within 3 years, the level is always Cautious.',
    ],
    careful: 'This is a simple points system made for ECONEX, not a professional assessment.',
  },
  recoLimits: {
    what: 'Companies that break one of your limits are left out before anything is ranked.',
    example: 'If you avoid Banking, all banks are left out, however good their scores are.',
    how: [
      'Each company is counted once, at the first limit it breaks.',
      'Cautious keeps the calmest 40% of shares, Balanced the calmest 75%, Adventurous all of them.',
    ],
  },
  recoList: {
    what: 'The best matches for your answers, at most 10. “Match” shows how well a company fits them. It is not the chance of making money.',
    example: 'Match 90 in Hybrid means the company ranks near the top of those that passed your limits.',
    how: [
      '“Why it fits” names things you care about where the company is in the top third of the scale.',
      '“Check first” names its weak points and anything ECONEX does not know.',
    ],
    careful: 'Do your own research before investing. Recent news is shown for information and does not change the order.',
  },
  recoTests: {
    what: 'Two tests. The first checks whether the lists follow the answers. The second checks what would have happened in the past.',
    how: [
      '“Breaks a limit” should be 0%. Similarity alone does not check limits, so it is not the main list.',
      '“Fit” uses the same weights as the methods. It shows that they do what they say, not that they pick winners.',
      'In the second test, a range that includes 0% means the difference could be luck.',
    ],
    careful: 'The investors in the first test are made up. No real people have tested the lists yet.',
  },
  newsCoverage: {
    what: 'How many of the companies ECONEX scores had news, how much of the news feed ECONEX received, and how many requests it has left today.',
    how: [
      'Every article is checked against every company, so one shared Indian news feed covers them all.',
      'Each company is counted once: news about it, only mentioned, or no relevant news.',
      'Requests are questions ECONEX may ask its news service. The free plan allows 25 a day, with up to 3 articles per answer. Failed attempts count too.',
    ],
    example: 'The news service listed 80 articles and ECONEX received 60: feed coverage is 75%.',
    careful: 'Feed coverage compares ECONEX with its news service, not with all news in India. 100% can still miss stories the service never listed.',
  },
  newsCheck: {
    what: 'Type or paste a news headline. The chosen model says whether it is good, bad or neutral news, and how sure it is. A simple word-list rule (VADER) reads it too, for comparison.',
    example: '“Infosys profit rises 12%, beats estimates” → positive. “TCS beats estimates; Infosys lags” can be positive for TCS but negative for Infosys: name the company to ask about.',
    careful: 'The model learned from Indian business headlines. It reads one headline at a time, not the full story, and can misread sarcasm or unusual wording.',
  },
  newsMix: {
    what: 'How many headlines from the last 7 days were read as positive, neutral or negative news.',
    example: '120 headlines: 45 positive, 60 neutral, 15 negative. Most news was routine, and good news outnumbered bad 3 to 1.',
    careful: 'More headlines about a company is not good or bad in itself. Big companies are simply written about more.',
  },
  newsCompanies: {
    what: 'The companies with the most headlines in the last 30 days, with how many were positive and negative and the average mood.',
    how: [
      'Mood score: each headline gets a score from −1 (surely bad news) to +1 (surely good news); this is the average.',
      'Click a company to see its own headlines and its day-by-day mood.',
    ],
    careful: 'The average hides detail: one very bad headline can matter more than five mildly good ones.',
  },
  newsCompany: {
    what: 'This company’s headlines and how the mood of its news changed day by day.',
    how: [
      'Each bar is one trading day: up (green) = good news on average, down (red) = bad news on average. Days without bars had no headlines.',
      'News after the market closes at 3:30 pm counts for the next trading day, because that is when the price can react.',
    ],
    careful: 'A day with one headline can swing the bar a lot. Hover a bar to see how many headlines it is based on.',
  },
  newsLatest: {
    what: 'The newest headlines about companies ECONEX follows, newest first, each with the model’s reading, the reason it was linked, and a link to the original article.',
    how: [
      '“About the company”: the headline names it. Only these are read by the AI model and counted in the mood.',
      '“Only mentioned”: the company is just one name in a list, a market round-up or the article’s text. Shown for context, never counted.',
    ],
    careful: 'A news service finds the articles; it does not catch every one, and the free plan limits how many ECONEX can fetch each day. Articles marked “Historical” were published long before they were collected.',
  },
  newsModels: {
    what: 'Four ways of reading headlines, tested on Indian headlines they never saw: a word-list rule (VADER), a word-counting model (logistic regression), FinBERT as published, and FinBERT trained further on Indian headlines.',
    example: 'Macro-F1 0.80 means the model got good, bad and neutral news mostly right, each counted equally. A model that called everything “neutral” would score about 0.2.',
    how: [
      'Indian headlines (SEntFiN): the main test, 15% of the headlines held back from training.',
      'Tweets and Financial PhraseBank: news written in a different style, to see if a model still works outside what it learned.',
      'The chosen model was picked on a separate check set before the test results were looked at.',
    ],
    careful: 'FinBERT was first trained on Financial PhraseBank, so its PhraseBank score is not a fair outside test.',
  },
  newsFeed: {
    what: 'Every article ECONEX collected. The news services it came from are named at the bottom of the page.',
    how: [
      'An article gets a sector when its headline names a company or a word from that sector, such as “bank stocks” or “crude oil”. No match means no sector.',
      'The AI model reads a headline once for each sector, because the same news can be good for one and bad for another.',
      'News about the whole economy, such as inflation or interest rates, is filed under “Whole market”.',
    ],
    example: '“Banks rally while steel slumps” should count as good news for Banking and bad news for Metals & Mining.',
    careful: 'Free news sources do not deliver everything that was published. New articles arrive several times a day; the time of the last update is shown above the list.',
  },
  sectorImpact: {
    what: 'For each sector: how many headlines it had, whether they were good or bad news, and how its shares moved on the same trading days.',
    how: [
      'News after the market closes at 3:30 pm counts for the next trading day.',
      'A mood is shown only with at least 3 headlines. Whether prices moved the same way is judged only on days that have closed.',
      'Sector move: the plain average of the companies ECONEX follows in that sector. “vs NIFTY 50” is that minus the whole market’s move.',
    ],
    example: 'Banking +1.50% while the NIFTY 50 rose 1.00%: banks did 0.50% better than the market. ₹10,000 in bank shares gained about ₹150.',
    careful: 'The average uses the companies ECONEX follows, not every company in the sector. World news may matter little for Indian shares.',
  },
  sectorRecord: {
    what: 'How often a clearly good or bad news mood pointed the same way as the sector’s move compared with the NIFTY 50.',
    how: [
      'The past test uses months of old headlines about the companies ECONEX follows. The second part uses the news ECONEX has collected itself.',
      'Counts only days with at least 3 headlines, a clear mood and a move of at least 0.25%.',
      'No percentage is shown before there are 30 such cases.',
    ],
    example: '18 of 30 cases = 60%. With so few cases, that could still be luck.',
    careful: 'Only “next day” says anything about looking ahead. A high same-day number may just mean that headlines describe what prices already did.',
  },
  about: {
    what: 'What this company does, in its own words (from the data provider).',
  },
  benchmark: {
    what: 'This company’s share price compared with the whole market (NIFTY 50) and with its own type of business (sector index), all starting at 100 on the first day of the chosen period.',
    example: 'If the company line ends at 130 and NIFTY 50 at 115, ₹100 in the share became about ₹130 while ₹100 in the market became about ₹115.',
    how: [
      'Every line starts at 100, so you compare the shape, not the price.',
      'Above the NIFTY 50 line = the share did better than the market over this period.',
    ],
    careful: 'Price only: dividends are left out on both sides. Doing better in the past does not mean it will do better in the future.',
  },
  indicatorValues: {
    what: 'The exact latest number of every chart tool ECONEX calculates, in one table.',
    careful: 'These are descriptions of past prices, not predictions or buy/sell signals.',
  },
  indicatorGlossary: {
    what: 'Simple meanings of the chart tools used on this page.',
  },

  // ── System ───────────────────────────────────────────────────────────────────
  platformStatus: {
    what: 'Whether each part of ECONEX is working right now.',
    how: ['“Up” = working, “down” = not reachable. The ms number is how fast it answered.'],
  },
  modelRegistry: {
    what: 'The AI models that have been built and tested on this computer.',
    careful: 'A model marked “experimental” or “research” was tested, but the pages do not rely on it.',
  },
  modelsUsed: {
    what: 'Each card is one job. The green bar is ECONEX, the grey bar is a simple way to do the same job.',
    example: 'To know whether news is good or bad, the simple way counts words like “profit” and “loss”. The model reads the whole headline. If it did not do better than counting words, we would not need it.',
    why: 'A model can sound clever and still be useless. Comparing it with something simple shows whether it really helps.',
    how: ['Look at the small text above the bars: for some jobs a bigger number is better, for others (errors, swings) a smaller one.', 'A “Weak spot” line tells you where the model did badly.'],
    careful: 'A good test result is not a promise. The model will still make mistakes.',
  },
  modelsNotUsed: {
    what: 'Ideas that were tried and did not work well enough.',
    example: 'A model tried to guess a company’s ESG score from its accounts. Giving every company the middle score was about as good, so ECONEX shows no guess.',
    why: 'Showing what failed is as honest as showing what worked.',
  },
  modelHealth: {
    what: 'Once a day ECONEX checks that its data is new, that the models were not changed, and whether today’s data still looks like the data used in the test.',
    example: 'Someone who learned to drive on quiet roads may do worse in heavy traffic. In the same way, a model tested on short headlines may do a bit worse on long ones.',
    how: ['“Fine” = nothing to do.', '“Not sure” = it looks different, but there are too few cases to know.', '“Clearly different” = the test tells us less about today. Open the model’s details to see how it did on similar cases.'],
    careful: 'These checks cannot count today’s mistakes. For that, people would have to label today’s news, and companies would have to publish their figures.',
  },
  logoutEverywhere: {
    what: 'Use this if you lost a phone or forgot to log out on another computer.',
    example: 'You logged in at a cyber café and left. Press the button at home, and the café computer is logged out too.',
  },
  account: {
    what: 'The details of the account you are logged in with.',
  },
  learningMode: {
    what: 'Beginner explanations add simple help boxes like this one under every section.',
    how: ['Turn them off when you feel comfortable. With the switch off, all help boxes and page guides disappear. Underlined words still show their meaning when you tap or hover them.'],
  },
};

/** What each planned (future-phase) module will do, in simple words. */
export const MODULE_ABOUT = {
  '/esg': 'Scores companies on how they treat the environment (pollution, energy), people (workers, safety) and how honestly they are run. ESG = Environmental, Social, Governance.',
  '/esg/reliability': 'Checks how much you can TRUST a company’s ESG information: is it complete, recent and checked by someone independent? This is kept separate from the ESG score itself.',
  '/greenwashing': '“Greenwashing” means a company claiming to be more eco-friendly than it really is. This module compares companies’ green claims with evidence. A claim without proof is not automatically called greenwashing.',
  '/watchlist': 'Your own list of companies to keep an eye on.',
  '/esg/sectors': 'How each type of business does on ESG: rated companies, the typical score, and the best and weakest company.',
  '/esg/compare': 'Put 2 to 4 companies side by side on ESG.',
  '/esg/methods': 'Shows how the ESG ranking changes with three ways of weighting the items: configured, equal and data-driven (PCA).',
  '/esg/prediction': 'Tests whether a company’s ESG figures can be estimated from its financial data, using three models (linear regression, random forest, XGBoost) compared fairly against simple rules. Estimates are shown only where a model clearly works, always with a likely range; never a guarantee.',
  '/news/impact': 'Shows, for each business type (sector), whether its news was good or bad and how its shares moved on the same days. It does not prove that the news caused the move.',
  '/news': 'All the Indian and world business news collected each day, each article marked as good, bad or neutral for the business types it touches.',
  '/models': 'Shows how accurate each AI model really was when tested on data it had never seen.',
  '/recommendations': 'Suggests companies that match your goals, your comfort with risk and your ESG preferences, and explains why. Suggestions only: ECONEX never buys or sells for you.',
  '/portfolios/new': 'Helps you build a portfolio: a mix of several shares that balances growth, risk and sustainability.',
  '/portfolios': 'Your saved portfolios and how they have done.',
  '/portfolios/suggested': 'Ready-made portfolios: matched to your profile, to the business types you choose, or spread over the whole market.',
  '/onboarding': 'A short set of questions about your goals, how long you plan to invest, and how comfortable you are with ups and downs.',
  '/assistant': 'An AI helper that answers your questions from ECONEX data and shows where each fact came from. The platform does all the calculations; the AI only puts the facts into simple words, and every number is checked.',
};
