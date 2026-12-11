/**
 * Plain-language explanations for every page and every card, in one place so the wording stays
 * consistent and later phases add theirs here too.
 *
 *  PAGE_INTROS[page]   → shown at the top of a page: what the page is for + how to use it.
 *  EXPLAINERS[section] → shown under a card title:
 *      what    one sentence: what this shows                       (always visible)
 *      why     why it is useful / what question it answers         (in “Learn more”)
 *      how     how to read it, step by step                        (in “Learn more”)
 *      careful what it does NOT tell you (honesty note)            (in “Learn more”)
 *
 * Writing rules: plain words, Indian context (₹, lakh/crore, NSE/BSE), describe — never advise
 * or predict, and say “rule of thumb” when a threshold is a convention rather than a fact.
 */

export const PAGE_INTROS = {
  dashboard: {
    summary: 'Your one-screen summary of how the Indian stock market did in the latest trading session.',
    steps: [
      'Start with the index cards at the top: they tell you whether the market as a whole went up or down.',
      'Look at Market breadth to see if most stocks joined the move or only a few.',
      'Scan the top gainers and losers to see which companies moved the most, then click any name for its full page.',
      'Use Sector performance to see which industries led and which lagged.',
    ],
  },
  marketOverview: {
    summary: 'A wider look at the market: every major index, every sector, and where the trading activity was concentrated.',
    steps: [
      'Broad indices show the overall market; sector indices show individual industries.',
      'Compare the sector bars: a market can rise overall while some industries fall.',
      'The “most active” tables show where buyers and sellers were busiest, by number of shares and by rupees.',
    ],
  },
  movers: {
    summary: 'The 10 companies in the ECONEX universe whose share price rose the most, and the 10 that fell the most, in the latest session.',
    steps: [
      'Each row shows the price now, the price at the previous close, and the change between them.',
      'Volume tells you how many shares traded: a big move on high volume had more participation behind it.',
      'The 30-session trend line shows whether today’s move continues a recent direction or breaks from it.',
      'Click a company to understand why it may have moved (news analysis arrives in Phase 4).',
    ],
    careful: 'A big one-day move is not by itself a reason to buy or sell. It often reverses, and it can come from company news, results, or simply a market-wide swing.',
  },
  stockExplorer: {
    summary: 'A searchable list of all 146 companies ECONEX tracks, with their latest price and size.',
    steps: [
      'Type a company name or its NSE symbol (for example “Reliance” or “TCS”) in the search box.',
      'Pick a sector to see only companies from one industry.',
      'Click any column heading to sort, for example by Market cap to see the biggest companies first.',
      'Click a company to open its detailed page with charts and financial numbers.',
    ],
  },
  stockDetails: {
    summary: 'Everything ECONEX knows about one company: its price history, technical indicators, risk measures and key financial numbers.',
    steps: [
      'The top card shows today’s price and change.',
      'The big chart shows the price history; switch the time range with the buttons (1M = one month … MAX = all history).',
      'The small charts below it (RSI, MACD, Drawdown) describe momentum and how far the price is from its peak.',
      '“What the indicators say now” translates the latest indicator values into plain sentences.',
      'Key statistics summarise the company’s size, profits and debt. Hover or tap any underlined term for its meaning.',
    ],
    careful: 'Indicators describe what already happened. They do not predict the future, and nothing on this page is investment advice.',
  },
  systemStatus: {
    summary: 'A health check of the parts that make ECONEX work, and the list of AI models that have been trained so far.',
    steps: [
      '“Up” means that part is running and reachable; “down” means something needs attention.',
      'Redis is optional: without it the app still works but scheduled data refreshes are off.',
      'The model registry stays empty until models are trained and tested in later phases. We never show untested models.',
    ],
  },
  settings: {
    summary: 'Your account details and display preferences.',
    steps: ['Turn beginner explanations on or off here. Investor preferences arrive with the profiling module in Phase 6.'],
  },
};

export const EXPLAINERS = {
  // ── Dashboard / market ───────────────────────────────────────────────────────
  keyIndices: {
    what: 'These cards show the main Indian market indices: a quick answer to “did the market go up or down?”',
    why: 'An index sums up hundreds of price moves into one number, so it is the fastest way to judge the overall mood of the market.',
    how: [
      'The big number is the index level; it matters less than the change below it.',
      'The change shows points and the % move since the previous close. Green ▲ = up, red ▼ = down.',
      'A move of about ±1% in a day is common; ±3% or more is a big day for Indian large-cap indices (a rough guide, not a rule).',
    ],
  },
  broadIndices: {
    what: 'Broad indices track large groups of companies from many industries, so they show how the market as a whole moved.',
    why: 'They answer “how did the market do?”. The NIFTY 50 and SENSEX cover the biggest companies; the NIFTY 500 also includes mid-sized and smaller firms; the Midcap index covers medium-sized firms only. India VIX is different: it measures expected volatility, not prices.',
    how: [
      'If NIFTY 50 rose but the Midcap index fell, big companies did better than medium-sized ones that day.',
      'If all of them moved the same way, the move was broad-based.',
      'For India VIX, a rising number means traders expect bigger swings ahead.',
    ],
  },
  sectorIndices: {
    what: 'Sector indices track companies from one industry each, such as IT, banks, pharma or autos, as published by NSE.',
    why: 'They show which parts of the economy investors favoured. Sectors often move for their own reasons: for example IT stocks react to the US economy and the rupee, banks to interest rates.',
    how: [
      'Compare each sector’s % change with the NIFTY 50: higher means the sector did better than the market.',
      'A sector can fall on a day the overall market rises.',
    ],
    careful: 'These are official NSE sector indices. The “Sector performance” bars further down use ECONEX’s own company list, so the two can differ slightly.',
  },
  breadth: {
    what: 'Breadth counts how many of the tracked stocks rose and how many fell in the latest session.',
    why: 'An index can be pushed up by a few giant companies even when most stocks fall. Breadth tells you whether a move was broad or narrow.',
    how: [
      'Green part of the bar = stocks that rose; red part = stocks that fell.',
      'The advance/decline ratio is risers ÷ fallers: above 1 = more risers, below 1 = more fallers.',
    ],
    careful: 'Breadth here covers the 146 ECONEX companies, not every stock listed on the exchange.',
  },
  volatility: {
    what: 'Volatility measures how much prices are swinging. Two views: India VIX (what traders expect next) and realised volatility (what actually happened recently).',
    why: 'Calm markets move in small steps; volatile markets move in big jumps both ways. Knowing which one you are in helps you understand the risk of holding shares right now.',
    how: [
      'India VIX is quoted as an annual %. As a commonly used rule of thumb, roughly below 15 is calm, 15–20 is normal, and above 20 is nervous.',
      'Realised volatility uses the last 20 trading days of NIFTY 50 prices, scaled to a yearly figure.',
      'If VIX is well above realised volatility, traders expect the coming weeks to be bumpier than the recent past.',
    ],
    careful: 'VIX rises when traders are worried, but it does not tell you which direction prices will move.',
  },
  gainers: {
    what: 'The stocks with the biggest percentage rise since the previous day’s close.',
    why: 'Large moves usually have a reason: results, news, a sector-wide trend or a broker report. They are a good starting point to find out what is happening.',
    how: [
      'Change % = (today’s price − previous close) ÷ previous close × 100.',
      'Check the volume: a rise on heavy trading had more buyers behind it.',
      'Click the company to see its longer history and decide whether this is a one-off or part of a trend.',
    ],
    careful: 'Yesterday’s biggest gainers are not more likely to be tomorrow’s gainers.',
  },
  losers: {
    what: 'The stocks with the biggest percentage fall since the previous day’s close.',
    why: 'Sharp falls often follow disappointing results, bad news or a sector selling off. Seeing them helps you notice risks in companies you follow.',
    how: [
      'The red ▼ figure is the % fall from the previous close.',
      'A fall on high volume means many shareholders were selling.',
      'A stock that has fallen is not automatically cheap: the reason for the fall matters.',
    ],
  },
  mostActiveVolume: {
    what: 'The stocks with the most shares traded in the session.',
    why: 'Heavy trading shows where investors’ attention is. Low-priced shares naturally trade in larger numbers, so also check the “by value” table.',
    how: ['Volume is in lakh (L, 1,00,000) or crore (Cr, 1,00,00,000) shares.'],
  },
  mostActiveValue: {
    what: 'The stocks where the most rupees changed hands (price × shares traded).',
    why: 'Traded value shows where the big money moved, and it is not distorted by share price the way volume is.',
    how: ['Values are in rupees: ₹1 Cr = ₹1,00,00,000.'],
  },
  sectorPerformance: {
    what: 'The average % change of the ECONEX companies in each industry, from best to worst.',
    why: 'It shows which industries led the market and which dragged it down, using the same company list everywhere in ECONEX.',
    how: [
      'Bars to the right (green) = the sector rose on average; to the left (red) = it fell.',
      'Every company counts equally (equal-weighted), so a small firm matters as much as a giant.',
      'Hover a bar to see how many companies rose or fell, and the official NSE sector index where one exists.',
    ],
    careful: 'Some sectors contain only a few ECONEX companies, so one big move can swing the average.',
  },
  bestWorstSectors: {
    what: 'The three industries that did best and the three that did worst in the latest session.',
    why: 'A quick shortcut to the sector chart, so you can see the leaders and laggards at a glance.',
  },

  // ── Stock explorer ───────────────────────────────────────────────────────────
  stockTable: {
    what: 'Every company ECONEX tracks, with today’s price, change, trading activity and size.',
    how: [
      'Click a column heading to sort; click again to reverse the order.',
      'Hover or tap any column heading with a dotted underline to see what it means.',
    ],
  },

  // ── Stock details ────────────────────────────────────────────────────────────
  quoteHeader: {
    what: 'The company’s latest share price and how much it changed since the previous trading day’s close.',
    how: [
      'Prev close is yesterday’s final price; Day shows today’s lowest and highest prices.',
      'The badges show the NSE symbol (the short code used on the exchange) and the sector ECONEX places it in.',
    ],
  },
  priceChart: {
    what: 'The share’s price history as daily candles, with trading volume at the bottom.',
    why: 'The chart shows the trend (rising, falling or flat), how volatile the share is, and how today compares with the past.',
    how: [
      'Each candle is one trading day: green = closed higher than it opened, red = closed lower. The thin lines show the day’s high and low.',
      'The bars at the bottom are volume (shares traded each day).',
      'Turn on moving averages (SMA 20/50/200) with the buttons above the chart: price above a rising long average is a common description of an uptrend.',
      'Move your mouse over the chart to read the exact open, high, low, close and volume for any day.',
    ],
    careful: 'Past price patterns do not reliably predict future prices.',
  },
  rsiChart: {
    what: 'RSI measures the speed of recent price moves on a 0–100 scale.',
    how: ['Above the 70 line = strong recent rises (“overbought” by convention). Below 30 = strong recent falls (“oversold”). In between = neutral.'],
    careful: 'Shares can stay above 70 or below 30 for a long time in a strong trend.',
  },
  macdChart: {
    what: 'MACD shows whether short-term momentum is speeding up or slowing down.',
    how: ['Blue line above the orange signal line (green bars) = momentum improving. Below it (red bars) = momentum fading.'],
  },
  drawdownChart: {
    what: 'How far the price was below its highest point so far, at each date.',
    how: ['0% means the price was at a new high. −30% means it was 30% below its peak. Deep, long dips show how painful holding the share has been.'],
  },
  performance: {
    what: 'How much the share returned over different periods, from one week to its full history, including dividends.',
    why: 'Looking at several periods together shows whether a recent move is part of a long trend or a short blip.',
    how: [
      'Green bars = the share gained over that period; red = it lost value.',
      'For one year or longer, hover a bar to see the CAGR: the equivalent steady yearly growth rate.',
      'Periods longer than the available price history are left out rather than guessed.',
    ],
    careful: 'Past returns do not predict future returns.',
  },
  signals: {
    what: 'The latest value of each indicator, translated into a plain sentence.',
    why: 'Indicators are easier to understand in words than as lines on a chart.',
    careful: 'These are textbook descriptions of the current state, not buy or sell signals and not forecasts.',
  },
  risk: {
    what: 'How bumpy the share’s price has been, how far it has fallen from its highs, and nearby price levels it has reacted to.',
    why: 'Two shares with the same return can carry very different risk. These numbers show what holding this share has felt like.',
    how: [
      'Higher volatility = bigger daily swings.',
      'Max drawdown (1Y) = the worst peak-to-bottom fall in the last year.',
      'Support and resistance are estimated from recent turning points; hover each label for details.',
    ],
  },
  keyStats: {
    what: 'The company’s size, profitability, debt and dividend in a few standard numbers.',
    why: 'Price charts show what investors paid; these numbers show what the business actually earns and owes.',
    how: [
      'Hover or tap any underlined term for a plain explanation.',
      'Compare a company with others in the SAME sector: a “normal” P/E or margin differs a lot between, say, banks and software firms.',
      '“—” means the data provider has no value for this company.',
    ],
    careful: 'These ratios come from the data provider (Yahoo Finance). ECONEX will calculate its own from company filings in Phase 3.',
  },
  about: {
    what: 'A short description of what the company does, from the data provider.',
  },
  indicatorGlossary: {
    what: 'Short definitions of the indicators used on this page.',
  },

  // ── System ───────────────────────────────────────────────────────────────────
  platformStatus: {
    what: 'Whether each part of ECONEX is running: the API, the database, the ML (maths) service and the cache.',
    how: ['Each service shows “up” or “down”, plus the time taken to answer.'],
  },
  modelRegistry: {
    what: 'The AI and statistical models that have been trained, tested and approved for use.',
    careful: 'It is empty on purpose until models are trained in later phases. ECONEX never shows results from untested models.',
  },
  account: {
    what: 'The details of the account you are logged in with.',
  },
  learningMode: {
    what: 'Beginner explanations add a short “what this tells you” note under every section, like this one.',
    how: ['Turn them off when you are comfortable with the terms. You can still open any explanation with its “What’s this?” link.'],
  },
};

/** Plain description of what each planned (future-phase) module will do. */
export const MODULE_ABOUT = {
  '/esg': 'Ranks companies by how well they manage Environmental, Social and Governance issues (for example emissions, worker safety, board independence), with a documented, transparent scoring method.',
  '/esg/reliability': 'Rates how trustworthy each company’s ESG data is (how complete, recent, consistent and independently checked it is), kept separate from how good the ESG performance itself looks.',
  '/greenwashing': 'Checks companies’ sustainability claims against evidence, and flags claims that are vague, unsupported or contradicted. An unsupported claim is not automatically called greenwashing.',
  '/esg/controversies': 'Tracks negative news events (pollution incidents, fines, labour disputes) and how they affect a company’s ESG picture.',
  '/news': 'Reads financial news and measures its tone (positive, negative, neutral) for each company. News tone is not the same as a price prediction.',
  '/macro': 'Explains how economy-wide events (RBI interest rate decisions, inflation, budget announcements) relate to markets and sectors.',
  '/forecasting': 'Statistical and machine-learning forecasts of risk and returns, always compared with simple baselines and shown with their uncertainty.',
  '/models': 'Shows how well each model actually performed on data it had never seen, compared with simple baselines.',
  '/recommendations': 'Suggests companies that match your goals, risk comfort and ESG preferences, and explains why. Suggestions, never orders: ECONEX does not trade.',
  '/portfolios/new': 'Helps you build a portfolio that balances return, risk and sustainability.',
  '/portfolios': 'Your saved portfolios and how they have performed.',
  '/optimizer': 'Shows the trade-offs between return, risk and ESG score, so you can see what you give up to gain something else.',
  '/rebalancing': 'Suggests when and how a portfolio could be brought back to its target mix.',
  '/simulator': 'Lets you test “what if” scenarios, such as a market fall or a change in your monthly investment.',
  '/retirement': 'Estimates how much you may need for retirement and how different saving plans could get you there, with ranges rather than single promises.',
  '/onboarding': 'A short questionnaire about your goals, time horizon and comfort with risk, used to personalise suggestions.',
  '/assistant': 'An AI research assistant that answers questions using ECONEX’s data and cites its sources. Calculations are done by the platform, not by the AI.',
};
