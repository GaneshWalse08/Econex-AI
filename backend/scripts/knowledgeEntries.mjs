/** Turns the website's help texts into searchable entries {key, title, aliases, text, page}. Shared by the builder and its test. */
const NAMES = {
  nifty50: 'NIFTY 50', nifty500: 'NIFTY 500', indiaVix: 'India VIX', prevClose: 'previous close', week52: '52-week range', adRatio: 'advance decline ratio',
  realisedVol: 'realised volatility', eod: 'end of day (EOD)', sma: 'moving average (SMA)', sma20: '20-day average', sma50: '50-day average', sma200: '200-day average', ema: 'EMA', rsi: 'RSI',
  macd: 'MACD', bollinger: 'Bollinger bands', pca: 'PCA', atr: 'ATR', cagr: 'CAGR', ttm: 'trailing twelve months (TTM)', yoy: 'year on year (YoY)', netIncome: 'net profit', eps: 'earnings per share (EPS)',
  pe: 'P/E ratio', pb: 'P/B ratio', roe: 'ROE', roce: 'ROCE', debtToEquity: 'debt to equity', zScore: 'z-score', esg: 'ESG', esgScore: 'ESG score', pillarE: 'environment score', pillarS: 'social score',
  pillarG: 'governance score', brsr: 'BRSR', scope12: 'Scope 1 and Scope 2 emissions', xbrl: 'XBRL', mae: 'MAE', r2: 'R squared', pValue: 'p-value', f1: 'F1 score', mcnemar: 'McNemar test', tfidf: 'TF-IDF', bm25: 'BM25',
  ndcg: 'nDCG', vader: 'VADER', finbert: 'FinBERT', distilbert: 'DistilBERT', xgboost: 'XGBoost', rmse: 'RMSE', auc: 'AUC', macroF1: 'macro F1', mlService: 'ML service', returnPerRisk: 'return per risk',
  upsAndDowns: 'ups and downs (volatility)', worstFall: 'worst fall (maximum drawdown)', marketCap: 'market cap', sensex: 'SENSEX',
  llm: 'language model (LLM)', rag: 'retrieval-augmented generation (RAG)', sebi: 'SEBI', demat: 'demat account', ipo: 'IPO', sip: 'SIP', bullBear: 'bull and bear market',
};
const ALIASES = {
  pe: ['pe', 'p/e', 'price to earnings', 'price earnings'], pb: ['pb', 'p/b', 'price to book'], roe: ['return on equity'], roce: ['return on capital employed'], marketCap: ['market capitalisation', 'market capitalization'],
  indiaVix: ['vix', 'fear index'], nifty50: ['nifty'], esg: ['e s g'], esgScore: ['esg rating'], upsAndDowns: ['volatility', 'risk of a share', 'standard deviation'], worstFall: ['max drawdown', 'maximum drawdown'],
  scope12: ['scope 1', 'scope 2', 'scope 1 and 2'], sma: ['moving average', 'sma'], debtToEquity: ['debt equity ratio', 'd/e'], pillarE: ['environment pillar'], pillarS: ['social pillar'], pillarG: ['governance pillar'],
  reliability: ['data reliability', 'reliability score'], efficientFrontier: ['efficient frontier'], dividendYield: ['dividend yield'], riskShare: ['risk parity', 'balanced risk'], returnPerRisk: ['sharpe ratio', 'sharpe'],
  financialQuality: ['financial health', 'financial quality score'], eps: ['eps'], yoy: ['yoy'], ttm: ['ttm'], environmentalClaim: ['green claim'], llm: ['llm', 'large language model'], rag: ['rag'], diversification: ['diversify', 'diversified', 'spread my money', 'spreading money'], stockExchange: ['nse', 'bse'], bullBear: ['bull market', 'bear market', 'bullish', 'bearish'],
  mutualFund: ['nav', 'mutual funds'], bond: ['bonds'], ipo: ['initial public offering'], bonusShares: ['bonus share', 'bonus issue'], netZero: ['carbon neutral'], carbonOffset: ['carbon credits', 'offsets'], dividend: ['dividends'], sentiment: ['news mood', 'news sentiment'],
};
const PAGE = [
  [/^(assistant|llm|rag|citation)/, '/assistant'],
  [/^(portfolio|improve|suggest|stockLimit|sectorLimit|keepStock|wholeShares|riskShare|returnPerRisk|efficientFrontier|turnover|hindsight|pastPeriods|correlation|worstFall|upsAndDowns|survivorship)/, '/portfolios/new'],
  [/^(reco|risk(Cap|Will|Level)|feature|rulePoints|similarity|limitBreaks|topSector|likelyRange|profile)/, '/recommendations'],
  [/^(gw|greenwashing|environmentalClaim|specificClaim|f1|precision|recall|mcnemar|distilbert|tfidf|bm25|sentenceEmbedding|ndcg)/, '/greenwashing'],
  [/^(news|sentiment|vader|finbert|macroF1|outOfDomain|feedCoverage|apiRequests|aboutCompany|onlyMentioned)/, '/news'],
  [/^(sector(Impact|Record)|abnormalReturn|walkForward|dieboldMariano|rmse|auc|rankCorrelation|eventStudy|sameDay|nextDay)/, '/news/impact'],
  [/^(m4|linearRegression|randomForest|xgboost|baselineModel|crossValidation|outOfFold|mae|r2|pValue|wilcoxon|estimateRange|logScale)/, '/esg/prediction'],
  [/^(reliability|completeness|assurance)/, '/esg/reliability'],
  [/^(esg|pillar|brsr|percentile|peerGroup|reportingBoundary|confidence|intensity|scope12|shrinkage|xbrl|pca|indicator)/, '/esg'],
  [/^(index|nifty|sensex|midcap|sectorIndex|indiaVix|points|breadth|adRatio|universe|equalWeighted|realisedVol|keyIndices|broadIndices|volatility|gainers|losers|mostActive|sectorPerformance|bestWorst)/, '/market'],
];
const pageOf = (key) => PAGE.find(([rx]) => rx.test(key))?.[1] ?? '/stocks';
const words = (key) => key.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();

export function entries({ GLOSSARY, EXPLAINERS, MODULE_ABOUT, method }) {
  const rows = Object.entries(GLOSSARY).map(([key, text]) => ({ key, title: NAMES[key] ?? words(key), aliases: ALIASES[key] ?? [], text, page: pageOf(key) }));
  for (const [key, e] of Object.entries(EXPLAINERS)) {
    const text = [e.what, ...[e.how].flat(), e.careful && `Be careful: ${[e.careful].flat().join(' ')}`].filter((t) => typeof t === 'string').join(' ');
    if (text) rows.push({ key: `card:${key}`, title: words(key), aliases: [], text: text.slice(0, 900), page: pageOf(key) });
  }
  for (const [page, text] of Object.entries(MODULE_ABOUT)) rows.push({ key: `page:${page}`, title: `The ECONEX page ${page}`, aliases: [], text, page });
  const pct = (w) => `${Math.round(w * 100)}%`;
  const pillars = { E: 'Environment', S: 'Social', G: 'Governance' };
  rows.push({ key: 'method:esg', title: 'how the ESG score is calculated', aliases: ['esg score calculated', 'calculate the esg score', 'esg methodology', 'how is esg calculated', 'esg formula'], page: '/esg/methods',
    text: `ECONEX calculates the ESG score from each company’s own BRSR report. ${Object.entries(pillars).map(([p, name]) => `${name} uses ${method.indicators.filter((i) => i.pillar === p)
      .map((i) => `${i.label.toLowerCase()} (${pct(i.weight)})`).join(', ')}.`).join(' ')} Each item is ranked against companies of the same business type (all companies when there are fewer than ${method.minPeersForSector}), `
      + `and the three parts are combined with the weights ${Object.entries(method.pillarWeights).map(([p, w]) => `${pillars[p]} ${pct(w)}`).join(', ')}. The result is a score from 0 to 100, where 50 is about average.` });
  for (const i of method.indicators) rows.push({ key: `indicator:${i.key}`, title: i.label, aliases: [], text: `${i.plain} Unit: ${i.unit}. It is ${pct(i.weight)} of the ${pillars[i.pillar]} part of the ESG score.`, page: '/esg' });
  return rows;
}
