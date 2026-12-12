/**
 * Beginner glossary: ONE definition per term, reused everywhere (<Term>, guides, explainers).
 *
 * Writing rules (for someone who has never invested):
 *  - Short sentences. Everyday words. Speak to "you".
 *  - Explain every technical word the first time, or don't use it.
 *  - Give a small rupee example where it helps.
 *  - Describe, never advise. Say "rule of thumb" when a number is just a convention.
 */
export const GLOSSARY = {
  // ── Basics ───────────────────────────────────────────────────────────────────
  share: 'A share is a tiny piece of ownership in a company. If you own 1 share of a company, you own a very small part of it.',
  index: 'An index is like a class average for a group of companies. Instead of checking 50 share prices one by one, you look at one number. If the index goes up, most of those companies went up.',
  nifty50: 'NIFTY 50 is the average-style score of India’s 50 biggest companies on the NSE (National Stock Exchange). When people say “the market went up today”, they usually mean this number went up.',
  sensex: 'SENSEX is like NIFTY 50, but for 30 big companies on the BSE (Bombay Stock Exchange). It is India’s oldest market score, and it usually moves in the same direction as NIFTY 50.',
  nifty500: 'NIFTY 500 covers India’s 500 biggest companies, so it also includes medium and smaller companies. It gives a wider picture than NIFTY 50.',
  midcap: 'Mid-cap means medium-sized companies: not giants, not tiny. Their prices usually jump up and down more than the biggest companies’ prices.',
  sectorIndex: 'A sector is a type of business, like banks, IT (software) or cars. A sector index is the score for just that group, so you can see if, for example, banks had a good day.',
  indiaVix: 'India VIX is the market’s “worry meter”. A low number means investors expect a calm market. A high number means they expect big ups and downs soon. It does not say whether prices will go up or down.',
  points: 'Points are just the unit an index is measured in. What matters more is the % change: +200 points on 25,900 is a rise of about 0.8%.',

  // ── Price words ─────────────────────────────────────────────────────────────
  price: 'The price of ONE share right now, in rupees. Example: ₹1,284 means buying one share costs about ₹1,284.',
  prevClose: 'Previous close: the share price at the end of the last trading day. Today’s rise or fall is measured from this price.',
  change: 'How much the price moved since the last trading day ended. ▲ green = went up, ▼ red = went down. Example: +2% on a ₹100 share means it is now about ₹102.',
  volume: 'Volume is how many shares were bought and sold today. Big volume = lots of people were trading this share. L = lakh (1,00,000) and Cr = crore (1,00,00,000) shares.',
  tradedValue: 'Traded value is the total money spent on this share today (price × shares traded). It shows where the most money moved.',
  marketCap: 'Market cap is the price tag of the WHOLE company: share price × total number of shares. It is how people say a company is “big” or “small”. L Cr = lakh crore (₹1,00,000 crore).',
  sparkline: 'A tiny chart of the closing price over the last 30 trading days (about 6 weeks). Going up from left to right means the price has been rising recently.',
  dayRange: 'Day range: the lowest and the highest price the share touched today.',
  week52: '52-week range: the lowest and highest price in the last one year. It shows if today’s price is near its 1-year high, its 1-year low, or in between.',
  candle: 'Each candle is one day. Its thick body runs from the opening price to the closing price. The thin lines above and below show the highest and lowest prices of that day. Green = the price ended the day higher than it started; red = it ended lower.',
  open: 'Open (O): the first price when the market opened that morning (9:15 am in India).',
  high: 'High (H): the highest price the share reached that day.',
  low: 'Low (L): the lowest price the share fell to that day.',
  close: 'Close (C): the last price when the market closed (3:30 pm in India). This is the price people usually quote.',

  // ── Market-wide ─────────────────────────────────────────────────────────────
  breadth: 'Breadth answers: “did most shares go up, or only a few?” We count how many shares rose and how many fell.',
  adRatio: 'Advance/decline ratio = shares that went up ÷ shares that went down. More than 1 means more shares went up than down.',
  universe: 'The ECONEX universe is our list of 146 Indian companies from 20 types of business. All our pages use this same list. It is not an official index.',
  equalWeighted: 'Equal-weighted means every company counts the same. A small company’s move counts as much as a giant company’s move.',
  realisedVol: 'Volatility means how wildly the price jumps up and down. 15% means a calm ride; 40% means a very bumpy ride. It is measured from past prices and shown per year.',

  // ── Data labels ─────────────────────────────────────────────────────────────
  eod: 'End of day: these prices are from when the market last closed. They are NOT live prices.',
  delayed: 'Delayed: prices from during the trading day, but a few minutes old. Do not use them for buying or selling.',
  source: 'Where the numbers come from. ECONEX uses Yahoo Finance data. It is free and unofficial, good for learning and research.',

  // ── Chart tools (indicators) ────────────────────────────────────────────────
  sma: 'SMA (simple moving average) is the average price over the last few days. SMA 50 = the average closing price of the last 50 trading days. It smooths out the daily ups and downs so you can see the general direction.',
  sma20: 'SMA 20 = the average closing price of the last 20 trading days (about 1 month). It shows the short-term direction.',
  sma50: 'SMA 50 = the average closing price of the last 50 trading days (about 2½ months). It shows the medium-term direction.',
  sma200: 'SMA 200 = the average closing price of the last 200 trading days (about 10 months). It shows the long-term direction.',
  ema: 'EMA is like SMA, but recent days count more, so it reacts faster when the price changes.',
  rsi: 'RSI is a 0–100 score of how fast the price has been moving lately. Above 70 = it rose very fast recently. Below 30 = it fell very fast recently. In between = normal. It does not tell you what happens next.',
  macd: 'MACD compares the short-term average price with the longer-term average price. When the blue line is above the orange line, the price has been gaining speed upwards recently; below it, the upward push has been fading.',
  bollinger: 'Bollinger bands are two dashed lines: a “normal high” and a “normal low” around the 20-day average. Most days the price stays between them. The band gets wider when prices are jumpy.',
  atr: 'ATR is how much the price usually moves in one day, in rupees. ATR ₹29 means the price typically swings about ₹29 between its daily high and low.',
  goldenCross: 'Golden cross: the 50-day average line crosses ABOVE the 200-day line. People see it as a sign the trend is improving. It is not a guarantee.',
  deathCross: 'Death cross: the 50-day average line crosses BELOW the 200-day line. People see it as a sign the trend is weakening. It is not a guarantee.',
  crosses: 'Golden cross: the 50-day average line crosses above the 200-day line (trend looks better). Death cross: it crosses below (trend looks weaker). They describe what already happened and often come late.',
  drawdown: 'Drawdown is how far the price is below its highest price so far. −20% means it is 20% lower than its best price. If it was ₹100 at its best and is ₹80 now, the drawdown is −20%.',
  support: 'Support is a price where the share recently stopped falling and bounced back up, like a floor. It is a guess from past prices; the price can fall through it.',
  resistance: 'Resistance is a price where the share recently stopped rising and turned down, like a ceiling. It is a guess from past prices; the price can rise through it.',

  // ── Returns ─────────────────────────────────────────────────────────────────
  totalReturn: 'Return is how much your money would have grown or shrunk. +10% means ₹10,000 became ₹11,000. Dividends (cash the company paid out) are included.',
  cagr: 'CAGR is the “average yearly growth”. If ₹10,000 became ₹12,100 in 2 years, the CAGR is 10% per year (10% then another 10%). It makes long periods easy to compare.',
  adjustedClose: 'Adjusted price: old prices corrected for dividends and share splits, so long-term returns are fair.',

  // ── Company money numbers (fundamentals) ────────────────────────────────────
  ttm: 'TTM means “the last 12 months” of results.',
  yoy: 'YoY means “compared with the same time last year”.',
  revenue: 'Revenue is all the money the company received from selling its products or services, before paying any costs. Think of it as the shop’s total sales.',
  netIncome: 'Net income is the profit left after paying ALL costs, interest and taxes. A minus sign means the company made a loss.',
  eps: 'EPS (earnings per share) is the profit for each single share. ₹60 EPS means each share “earned” ₹60 of profit in the year.',
  pe: 'P/E (price-to-earnings) tells you how many rupees people pay for ₹1 of the company’s yearly profit. P/E 20 = you pay ₹20 for every ₹1 of profit. High P/E can mean people expect growth, or that the share is expensive.',
  pb: 'P/B (price-to-book) compares the share price with what the company owns minus what it owes (its “book value”). Below 1 means the market values it below that paper value.',
  roe: 'ROE (return on equity) shows how much profit the company makes from the owners’ money. ROE 15% = ₹15 profit each year for every ₹100 of owners’ money.',
  debtToEquity: 'Debt-to-equity shows how much the company has borrowed compared with the owners’ money. 0.5 = ₹50 of loans for every ₹100 of owners’ money. Higher = more borrowing.',
  currentRatio: 'Current ratio = money the company will have soon ÷ bills it must pay soon. Above 1 means it can cover its near-term bills.',
  operatingMargin: 'Operating margin: out of every ₹100 of sales, how many rupees are profit from the main business (before interest and tax).',
  netMargin: 'Net margin: out of every ₹100 of sales, how many rupees are final profit. 10% = ₹10 profit on ₹100 of sales.',
  revenueGrowth: 'Revenue growth: how much more (or less) the company sold compared with a year ago.',
  earningsGrowth: 'Earnings growth: how much more (or less) profit the company made compared with a year ago.',
  freeCashFlow: 'Free cash flow is the cash left after the company paid its running costs and its investments (like new factories). A minus sign means it spent more cash than it brought in.',
  dividendYield: 'Dividend yield: the cash the company pays its shareholders each year, as a % of the share price. 2% = about ₹2 a year for every ₹100 of shares you hold.',
  providerAggregated: 'These numbers are calculated by the data provider (Yahoo Finance). ECONEX will calculate its own from company reports later.',

  // ── Platform ────────────────────────────────────────────────────────────────
  dataQuality: 'A data warning means something in the raw data looks wrong, for example a price drop caused by a company splitting into two. Numbers around that date may be misleading.',
  mlService: 'The ML service is the part of ECONEX that does the maths: it loads prices and calculates the chart tools.',
  modelRegistry: 'The list of AI models that have been built and tested. It stays empty until a model passes its tests.',
};

export function definition(key) {
  return GLOSSARY[key] ?? null;
}
