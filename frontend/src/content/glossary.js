/**
 * Plain-language glossary: ONE definition per term, reused by every page (<Term>, explainers).
 * Rules for writing entries: everyday words, no unexplained jargon, describe — never advise,
 * and say when something is a rule of thumb rather than a fact.
 */
export const GLOSSARY = {
  // ── Market basics ────────────────────────────────────────────────────────────
  index: 'A single number that tracks the combined price of a group of companies. If the index rises 1%, the group as a whole became about 1% more valuable.',
  nifty50: 'The NIFTY 50 tracks 50 of the largest companies listed on the National Stock Exchange (NSE). It is the most-quoted measure of how “the Indian market” did.',
  sensex: 'The SENSEX tracks 30 large, established companies listed on the Bombay Stock Exchange (BSE). Older than the NIFTY and usually moves in the same direction.',
  nifty500: 'The NIFTY 500 tracks the 500 largest NSE companies, so it includes mid-sized and smaller firms too. It gives a wider view than the NIFTY 50.',
  midcap: 'Mid-cap companies are medium-sized: smaller than the giants but well established. Their prices usually swing more than large companies.',
  sectorIndex: 'A sector index tracks companies from one industry only, for example NIFTY IT (software companies) or NIFTY Bank (banks). It shows how that industry did.',
  indiaVix: 'India VIX is the market’s “fear gauge”. It is worked out from NIFTY option prices and shows how much traders EXPECT prices to swing over the next 30 days. Higher = more nervous.',
  points: 'Index “points” are just the index’s units. +200 points on a NIFTY of 25,900 is about +0.8%. The percentage is the easier number to compare.',

  // ── Price fields ─────────────────────────────────────────────────────────────
  price: 'The latest price of one share, in rupees.',
  prevClose: 'Previous close: the share’s price at the end of the previous trading day. Today’s change is measured from this number.',
  change: 'How much the price moved since the previous close, in rupees and as a percentage. Green ▲ means it went up, red ▼ means it went down.',
  volume: 'Volume: how many shares changed hands during the day. High volume means many people were buying and selling. L = lakh (1,00,000), Cr = crore (1,00,00,000).',
  tradedValue: 'Traded value: the total rupee amount that changed hands (price × number of shares traded). It shows where the most money moved.',
  marketCap: 'Market capitalisation: the total value of all the company’s shares (share price × number of shares). It is the usual way to say how “big” a company is.',
  sparkline: 'A tiny line chart of the last 30 trading days’ closing prices. It shows the recent direction at a glance; there are no numbers on purpose.',
  dayRange: 'Day range: the lowest and highest price the share traded at today.',
  week52: '52-week range: the lowest and highest price in the last year. It shows where today’s price sits compared with the past year.',
  candle: 'Each candle is one day. The thick body runs from the opening price to the closing price; the thin lines (wicks) show the day’s high and low. Green = closed higher than it opened, red = closed lower.',

  // ── Market-wide measures ─────────────────────────────────────────────────────
  breadth: 'Market breadth counts how many stocks went up versus down. It tells you whether a move was broad (most stocks joined in) or narrow (a few big names did it).',
  adRatio: 'Advance/decline ratio = number of rising stocks ÷ number of falling stocks. Above 1 means more stocks rose than fell; below 1 means the opposite.',
  universe: 'The ECONEX universe is the list of 146 NSE companies (across 20 sectors) that this research platform tracks. It is our own list, not an official index.',
  equalWeighted: 'Equal-weighted means every company counts the same, whatever its size. A small company’s move matters as much as a giant’s.',
  realisedVol: 'Realised volatility measures how much the price actually jumped around in the past, expressed as a yearly percentage. Bigger number = bumpier ride.',

  // ── Freshness / data ─────────────────────────────────────────────────────────
  eod: 'End of day: these numbers are from the last completed trading session. They are not live prices.',
  delayed: 'Delayed: prices taken during market hours but several minutes old. Not suitable for trading decisions.',
  source: 'Where the numbers come from. ECONEX uses Yahoo Finance data, which is unofficial and meant for research and learning.',

  // ── Technical indicators ─────────────────────────────────────────────────────
  sma: 'Simple moving average (SMA): the average closing price over the last N days. It smooths out daily noise so the overall direction is easier to see.',
  ema: 'Exponential moving average (EMA): like an SMA, but recent days count more, so it reacts faster to new moves.',
  rsi: 'Relative Strength Index (RSI, 0–100) compares recent up-days with recent down-days. By convention, above 70 is called “overbought” and below 30 “oversold”. It describes momentum; it does not predict a reversal.',
  macd: 'MACD compares a fast (12-day) and a slow (26-day) moving average. When the MACD line is above its signal line, short-term momentum is stronger than usual; below it, weaker.',
  bollinger: 'Bollinger Bands draw a channel two standard deviations above and below the 20-day average. The channel widens when prices get jumpy and narrows when they calm down.',
  atr: 'Average True Range (ATR): the typical size of one day’s price swing, in rupees. A simple way to see how much a share normally moves in a day.',
  goldenCross: 'Golden cross: the 50-day average moves above the 200-day average. Traders read it as a sign of an improving trend. It is a description of the past, not a guarantee.',
  deathCross: 'Death cross: the 50-day average moves below the 200-day average. Traders read it as a weakening trend. Again, a description, not a forecast.',
  crosses: 'A golden cross is when the 50-day average rises above the 200-day average (read as an improving trend); a death cross is the opposite. Both describe what already happened and often come late.',
  drawdown: 'Drawdown: how far the price is below its highest point so far, in %. −20% means the share is 20% below its peak. Max drawdown is the worst such fall in the period.',
  support: 'Support: a price level where the share has recently stopped falling and bounced. Estimated from past turning points; markets can and do break through it.',
  resistance: 'Resistance: a price level where the share has recently stopped rising and turned down. Also an estimate from past turning points, not a prediction.',

  // ── Returns ──────────────────────────────────────────────────────────────────
  totalReturn: 'Total return: how much an investment would have grown or shrunk over the period, including dividends paid out.',
  cagr: 'CAGR (compound annual growth rate): the steady yearly growth rate that would turn the starting value into the ending value. It makes 3-year and 5-year results comparable to one year.',
  adjustedClose: 'Adjusted close: past prices corrected for dividends and share splits, so returns over long periods are fair comparisons.',

  // ── Fundamentals ─────────────────────────────────────────────────────────────
  ttm: 'TTM (trailing twelve months): the total for the last four reported quarters, i.e. the most recent full year of results.',
  yoy: 'YoY (year on year): compared with the same period one year earlier.',
  revenue: 'Revenue: the total money the company earned from selling its products and services, before any costs.',
  netIncome: 'Net income (profit): what is left from revenue after paying all costs, interest and taxes. Negative means a loss.',
  eps: 'EPS (earnings per share): net profit divided by the number of shares. How much profit each single share “earned”.',
  pe: 'P/E (price-to-earnings): share price ÷ earnings per share. Roughly, how many rupees investors pay for ₹1 of yearly profit. Higher can mean investors expect growth — or that the share is expensive.',
  pb: 'P/B (price-to-book): share price ÷ book value per share (what the company’s assets minus debts are worth on paper). Below 1 means the market values it below its accounting value.',
  roe: 'ROE (return on equity): profit as a % of the shareholders’ money in the business. It shows how efficiently the company turns that money into profit.',
  debtToEquity: 'Debt-to-equity: how much the company has borrowed compared with its shareholders’ money. 0.5 means ₹0.50 of debt for every ₹1 of equity. Higher = more reliance on loans.',
  currentRatio: 'Current ratio: short-term assets ÷ short-term bills. Above 1 means the company has more coming in soon than it owes soon.',
  operatingMargin: 'Operating margin: profit from the main business as a % of revenue, before interest and tax.',
  netMargin: 'Net margin: final profit as a % of revenue. 10% means ₹10 of profit for every ₹100 of sales.',
  revenueGrowth: 'Revenue growth: how much sales grew compared with a year earlier.',
  earningsGrowth: 'Earnings growth: how much profit grew compared with a year earlier.',
  freeCashFlow: 'Free cash flow: cash the business generated after paying for its running costs and investments. Negative means it spent more cash than it brought in.',
  dividendYield: 'Dividend yield: yearly dividend per share ÷ share price. 2% means about ₹2 paid out each year for every ₹100 invested at today’s price.',
  providerAggregated: 'Provider-aggregated: these ratios are calculated by the data provider (Yahoo) from company filings. ECONEX will calculate its own from annual reports in a later phase.',

  // ── Platform ─────────────────────────────────────────────────────────────────
  dataQuality: 'A data-quality warning means something in the raw data looks wrong (for example a price jump caused by a company splitting into two). Numbers that span that date may be misleading.',
  mlService: 'The ML service is the Python part of ECONEX that does the maths: it loads market data, computes indicators and, in later phases, runs the AI models.',
  modelRegistry: 'The model registry lists the AI models that have been trained and tested. A model only appears here after it has been evaluated against simple baselines.',
};

export function definition(key) {
  return GLOSSARY[key] ?? null;
}
