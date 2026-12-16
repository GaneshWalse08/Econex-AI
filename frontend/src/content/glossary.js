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
  momentum: 'Momentum here is simply how much the price changed over the last 20 trading days (about one month), in %. +5% means the price is 5% higher than a month ago.',
  pca: 'PCA (principal component analysis) is a statistics method that finds which items tend to move together. Here it is used only to suggest weights for comparison.',
  spearman: 'Rank agreement (Spearman correlation) compares two orderings. 1 = same order, 0 = unrelated, −1 = exactly reversed.',
  benchmark: 'A benchmark is a yardstick to compare with. For a share, it is usually the whole market (NIFTY 50) or the index of its own sector.',
  watchlist: 'A watchlist is your personal list of shares to follow. It is only a list: nothing is bought.',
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
  providerAggregated: 'These numbers are calculated by the data provider (Yahoo Finance). ECONEX calculates its own versions from the yearly statements in “Financial health”.',

  // ── Our own ratios (Phase 3) ────────────────────────────────────────────────
  fiscalYear: 'A fiscal year is a company’s accounting year. In India it usually runs from 1 April to 31 March, so “FY26” means April 2025 to March 2026.',
  annual: 'Annual data: these numbers come from the company’s yearly results, so they change only once a year.',
  consolidated: 'Consolidated means the parent company and all the companies it owns, added together, like one family’s total income instead of one person’s.',
  standalone: 'Standalone means only the parent company itself, without the other companies it owns.',
  roce: 'ROCE (return on capital employed) shows how much business profit the company makes from ALL the money working in it, borrowed and owned. ROCE 20% = ₹20 profit a year for every ₹100 used in the business.',
  interestCover: 'Interest cover = business profit ÷ interest the company pays on its loans. 10 means profit is 10 times the interest bill, so paying the interest is easy. Below about 2 is tight.',
  cagr: 'CAGR (compound annual growth rate) is the average growth per year over several years. Sales going from ₹100 to ₹133 in 3 years is a CAGR of about 10% a year.',
  dividendPayout: 'Dividend payout: the share of the year’s profit that the company paid out to shareholders as cash. 30% = ₹30 paid out for every ₹100 of profit.',
  financialQuality: 'Financial health score (0–100): ECONEX’s summary of how profitable, stable, growing and reasonably priced a company is, COMPARED WITH companies of the same type. 50 = about average for its group.',
  zScore: 'Compared with peers: we measure how far a company is above or below the average of similar companies. 0 = average, positive = better than most, negative = worse than most.',

  // ── ESG (Phase 3) ───────────────────────────────────────────────────────────
  esg: 'ESG stands for Environmental, Social and Governance. It looks at how a company treats nature (E), people (S), and how honestly and carefully it is run (G).',
  esgScore: 'ESG score (0–100): how a company’s reported environment, people and governance numbers compare with similar companies. 50 = about average for its group. It does NOT say whether the share price will go up.',
  pillarE: 'E (Environmental): pollution, energy use, water use and waste, measured per ₹1 crore of sales so big and small companies can be compared.',
  pillarS: 'S (Social): how the company treats people: women in the workforce, worker safety and how often people leave.',
  pillarG: 'G (Governance): how the company is run: women on the board, fines and penalties paid, customer data leaks, and staff disciplined for bribery or corruption.',
  brsr: 'BRSR (Business Responsibility and Sustainability Report) is a yearly report that SEBI, India’s market regulator, requires from the 1,000 largest listed companies. It contains their environment, people and governance numbers.',
  percentile: 'Percentile: where a company stands in its group. 80th percentile = it did better than about 80 out of 100 similar companies on that item.',
  peerGroup: 'Peer group: the companies we compare against. Usually companies of the same type (sector); if fewer than 5 of them reported, we compare with all companies instead.',
  reportingBoundary: 'A BRSR report covers either the company alone (standalone) or the company plus the companies it owns (consolidated). A standalone report can show smaller totals than the group really has. Example: a parent with ₹10,000 crore of sales whose subsidiaries add ₹30,000 crore more.',
  completeness: 'Completeness: how much of the information we score the company actually reported. 100% = everything; 40% = less than half.',
  confidence: 'Confidence: how much weight you can put on the score, based on how complete, recent and independently checked the data is. It is shown NEXT TO the score and never changes it.',
  reliability: 'Data reliability: how much you can TRUST a company’s ESG numbers (complete? recent? checked by someone independent? consistent?). It is separate from how GOOD the numbers are.',
  assurance: 'Assurance means an independent firm checked the company’s numbers. “Reasonable” is a thorough check, “limited” is a lighter check, “none” means nobody outside the company checked them.',
  intensity: 'Intensity: an amount divided by the company’s sales, e.g. tonnes of emissions per ₹1 crore of sales. This lets a small and a big company be compared fairly.',
  scope12: 'Scope 1 emissions come from fuel the company burns itself (boilers, vehicles). Scope 2 come from the electricity it buys. Together they show its own climate impact.',
  shrinkage: 'When a company reported only a little, we pull its score toward the typical score of its group, so it is not ranked very high or very low on just a few numbers.',
  xbrl: 'XBRL is a computer-readable format for company filings. Numbers in XBRL can be read automatically, which avoids copying mistakes.',

  // ── AI models and how they are tested (Phase 4) ─────────────────────────────
  linearRegression: 'Linear regression is the simplest prediction model: it adds up each input times a fixed weight, like “every extra ₹1,000 crore of revenue adds about X to energy use”. Easy to explain, but it cannot capture curves.',
  randomForest: 'A random forest asks hundreds of simple yes/no decision trees (“is revenue above ₹5,000 crore?”) and averages their answers. It can capture curves and combinations, but is harder to explain.',
  xgboost: 'XGBoost builds decision trees one after another, each one fixing the mistakes of the ones before. It often wins on tables of numbers, but can learn noise when there are few companies.',
  baselineModel: 'A baseline is a deliberately simple rule to beat, like “guess the typical value for every company”. If a clever model cannot beat it, the model has not learned anything useful, and ECONEX says so.',
  crossValidation: 'Cross-validation tests a model fairly: the companies are split into 5 groups, the model learns from 4 and is scored on the 5th it has never seen, and this is repeated so every company is tested once. ECONEX repeats the whole thing 5 times.',
  outOfFold: 'An out-of-fold prediction is what the model guessed for a company while that company was hidden from it. Comparing it with the real reported value shows how good the model really is.',
  mae: 'Mean absolute error (MAE) is the typical size of a mistake. MAE 8 on a 0–100 score means the guess is usually about 8 points off, in either direction. Smaller is better.',
  r2: 'R² says how much of the differences between companies a model explains. 1 = all of it, 0 = no better than guessing the average, below 0 = worse than guessing the average.',
  pValue: 'A p-value answers: “if the model were really no better, how likely is a win this big by luck?” Below 0.05 (5%) is the usual line for calling a difference real rather than luck.',
  wilcoxon: 'The Wilcoxon test compares two models on the same test cases, one case at a time, to check whether one is better more often than luck would explain. It gives a p-value.',
  estimateRange: 'The likely range is built from the model’s own past mistakes: in testing, 8 out of 10 real values fell inside a range this wide. It is a measure of uncertainty, not a guarantee.',
  logScale: 'Company footprints range from a few thousand to many millions, so the models work on the number of zeros (log scale). An error of 0.3 on this scale means the guess is typically off by a factor of 2 (×2 or ÷2).',
  environmentalClaim: 'An environmental claim is a sentence in which a company says something about its effect on nature, like “we cut emissions by 12%” or “we are committed to a greener future”.',
  greenwashing: 'Greenwashing means making a company look more eco-friendly than it is, for example with vague promises or figures that do not match. A vague sentence is a reason to look closer, not proof of greenwashing.',
  specificClaim: 'A specific claim gives something you can check: a number, a target year, a starting year (baseline) or an outside check (assurance). “Cut water use 15% versus FY22” is specific; “we care for water” is not.',
  f1: 'F1 combines two things: of the sentences the model flagged, how many were right (precision), and of the sentences it should have flagged, how many it found (recall). 1 = perfect, 0 = useless.',
  precision: 'Precision: of everything the model flagged, the share that was right. 0.80 means 8 of every 10 flagged sentences really were claims.',
  recall: 'Recall: of everything the model should have flagged, the share it found. 0.80 means it found 8 of every 10 real claims and missed 2.',
  mcnemar: 'McNemar’s test compares two classifiers on the same sentences, looking only at the sentences where exactly one of them was wrong. It gives a p-value: small means the difference is not luck.',
  distilbert: 'DistilBERT is a smaller, faster version of BERT, an AI language model that reads whole sentences in context. It is fine-tuned here to recognise environmental claims.',
  tfidf: 'TF-IDF turns a sentence into word counts, giving more weight to rare, telling words. A simple model (logistic regression or SVM) then learns which words point to a claim.',
  bm25: 'BM25 is classic keyword search: it finds passages that share the words of your question, giving rare words more weight. Fast and transparent, but misses synonyms.',
  sentenceEmbedding: 'Semantic search (Sentence-Transformers) turns each passage into a list of numbers that captures its meaning, so “cut CO2” can match “reduced greenhouse gas emissions” even with no words in common.',
  ndcg: 'nDCG@10 scores a search result list: 1 = all the right passages at the very top of the first 10 results, 0 = none in the first 10. Higher is better.',

  riskCapacity: 'Risk you can take: how well your situation could absorb a loss. It depends on when you need the money, your emergency savings, your income and how much of your savings you invest.',
  riskWillingness: 'Risk you want to take: how comfortable you are with losses. It depends on how you would react to a fall, the biggest fall you accept and your experience.',
  featureGrowth: 'Growth: how fast sales and profit rose last year compared with the other companies. 100 = fastest, 0 = slowest. Past growth may not continue.',
  featureValue: 'Low price for its profit: compares the share price with the yearly profit (P/E), using the less flattering of last year and the last 12 months. 100 = cheapest here. A share can be cheap for a good reason.',
  featureCalm: 'Calm price: how little the share price jumped around in the last year. 100 = calmest here, 0 = bumpiest.',
  featureSector: 'Business you prefer: whether the company is in one of the business types you marked as “Prefer”.',
  rulePoints: 'Rule points: on each thing you care about, a company gets full points for a score of 67 or more, half for 34 to 66, and none below that.',
  similarity: 'Similarity compares the pattern of your wishes with the pattern of a company’s strengths (cosine similarity). 100 = same pattern, 50 = unrelated.',
  limitBreaks: 'Breaks a limit: of the suggested companies, the share that break at least one of the investor’s limits. Lower is better.',
  recoFit: 'Fit: the average score (0–100) of the suggested companies on the things this investor cares about. 50 is about an average company.',
  topSector: 'Biggest business type: the largest share of the list that is in one business type. Lower means the list is more spread out.',
  recoStability: 'Stability: if every number changes a tiny bit, how much of the list stays the same. Higher is better.',
  likelyRange: 'Difference per quarter: how much the list gained or lost compared with holding every company equally, on average every 3 months. Below it is the likely range (95%). If the range includes 0%, the difference could be luck.',
  feedCoverage: 'Feed coverage: of the articles the news service listed in the last 7 days, the share ECONEX received. Example: 60 of 80 = 75%.',
  apiRequests: 'Request: one question to the news service, answered with up to 3 articles. The free plan allows 25 a day and starts again at 5:30 am IST.',
  aboutCompany: 'About the company: the headline names the company and is not just a list or market round-up. Only these headlines count towards the company’s news mood.',
  onlyMentioned: 'Only mentioned: the company’s name appears in a list, a market round-up or the article’s text, but the article is not clearly about it. These never count towards the mood.',
  sentiment: 'Sentiment is the mood of a piece of news for a company: positive (good news), negative (bad news) or neutral (routine facts).',
  vader: 'VADER is a fixed list of words with mood scores (“soars” good, “plunges” bad) plus a few rules for “not” and “very”. No training: simple and transparent, but it does not understand finance.',
  finbert: 'FinBERT is an AI language model (BERT) trained further on financial text to tell good from bad financial news. ECONEX tests it as published and after extra training on Indian headlines.',
  macroF1: 'Macro-F1 scores a model that sorts items into several groups: it computes F1 for each group (positive, neutral, negative) and averages them equally, so ignoring a small group is punished. 1 = perfect.',
  outOfDomain: 'Out-of-domain test: checking a model on text written differently from what it learned (for example tweets instead of headlines). It shows whether the model still works in new settings.',
  abnormalReturn: 'Return vs the market (abnormal return): the share’s percentage move minus the NIFTY 50’s move the same day. +1% means it did 1 percentage point better than the market.',
  walkForward: 'Walk-forward testing: train on all earlier months, test on the next month, then move one month on and repeat. The model never sees the future it is tested on.',
  dieboldMariano: 'The Diebold-Mariano test checks whether one forecasting model’s errors are really smaller than another’s or the gap could be luck. Small p (below 0.05) = a real difference.',
  rmse: 'RMSE (typical error) is roughly the usual size of a prediction’s miss, giving big misses extra weight. Smaller is better.',
  auc: 'AUC scores how well a model ranks ups above downs: 0.5 = no better than a coin toss, 1 = perfect.',
  rankCorrelation: 'Rank correlation (information coefficient): on each day, do shares the model ranked higher really do better? 0 = no link, 1 = perfect order. Values near 0.02 are typical even for useful signals.',
  eventStudy: 'An event study looks at how prices moved around a type of event (here, news days) on average, compared with normal days.',

  sameDay: 'Same day: the sector’s move on the trading day the news belongs to. The news may only describe a move that already happened.',
  nextDay: 'Next day: the sector’s move on the trading day after the news. This is the one that matters for looking ahead.',

  // ── Platform ────────────────────────────────────────────────────────────────
  dataQuality: 'A data warning means something in the raw data looks wrong, for example a price drop caused by a company splitting into two. Numbers around that date may be misleading.',
  mlService: 'The ML service is the part of ECONEX that does the maths: it loads prices and calculates the chart tools.',
  modelRegistry: 'The list of AI models that have been built and tested. It stays empty until a model passes its tests.',
};

export function definition(key) {
  return GLOSSARY[key] ?? null;
}
