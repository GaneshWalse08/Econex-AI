import { Company, FinancialFundamental, Quote } from '../models/market.models.js';
import { NewsItem } from '../models/ml.models.js';
import * as companySvc from '../services/company.service.js';
import * as esg from '../services/esg.service.js';
import * as gw from '../services/greenwashing.service.js';
import * as investor from '../services/investor.service.js';
import * as market from '../services/market.service.js';
import * as news from '../services/news.service.js';
import * as portfolio from '../services/portfolio.service.js';
import * as prediction from '../services/prediction.service.js';
import * as reco from '../services/recommendation.service.js';
import * as stock from '../services/stock.service.js';
import * as watchlist from '../services/watchlist.service.js';
import { getOrSet } from '../utils/cache.js';
import { day, inr, isNum, lines, list, move, num, ratioPct } from './format.js';
import { KNOWLEDGE_MATCH, searchAllReports, searchKnowledge, searchReport } from './search.js';

/**
 * The assistant's tools. Each one READS what an ECONEX page already shows and returns sources:
 *   { key, title, page, asOf, origin, summary, lines[], table?, links?, quotes? }
 * `summary` is a complete plain sentence (the built-in answer uses it); `lines` are the single facts behind it. Every
 * number is written here, by code. A missing number is left out or said to be missing: never zero, never guessed.
 */
const FILING = 'Company BRSR report (filed with SEBI)';
const YAHOO = 'Yahoo Finance, delayed';
const path = (symbol) => `/stocks/${encodeURIComponent(symbol)}`;
const PILLAR = { E: 'Environment', S: 'Social', G: 'Governance' };
const INDICATOR = {
  ghgIntensity: ['greenhouse-gas emissions', 'tCO2e per ₹ crore of revenue'], energyIntensity: ['energy use', 'GJ per ₹ crore of revenue'], renewableShare: ['renewable share of energy', '%'],
  waterIntensity: ['water use', 'kL per ₹ crore of revenue'], wasteIntensity: ['waste', 'tonnes per ₹ crore of revenue'], wasteRecoveredShare: ['share of waste recycled or recovered', '%'],
  womenWorkforceShare: ['women in the workforce', '%'], ltifr: ['lost-time injury rate', 'per million hours worked'], fatalityRate: ['work-related deaths', 'per 10,000 people'],
  turnoverRate: ['employees leaving in the year', '%'], womenDirectorShare: ['women on the board', '%'], finesPenalties: ['fines or penalties paid', 'in the year'],
  dataBreaches: ['customer data breaches', 'in the year'], corruptionActions: ['disciplinary actions for bribery or corruption', 'in the year'],
};
/** These are scored per ₹ of revenue. The plain figure can be there while the comparison was not possible. */
const PLAIN_FIGURE = { ghgIntensity: 'scope1Emissions', energyIntensity: 'energyTotal', waterIntensity: 'waterWithdrawal', wasteIntensity: 'wasteGenerated' };
const value = (v, unit) => (isNum(v) ? `${num(v, Math.abs(v) < 1 ? 3 : 1)}${unit === '%' ? '%' : ` ${unit}`}` : null);
/** A service that has nothing for this company answers 404: that is "no data", not a failure. */
const orNull = (p) => p.catch((err) => { if (err.status === 404) return null; throw err; });
const companyName = (c, symbol) => (c?.name ?? symbol).replace(/\s+(Limited|Ltd\.?)$/i, '');
const origin = (o) => (o === 'gdelt' ? 'GDELT' : o);

async function company_overview({ symbol }) {
  const { data: d } = await companySvc.getOverview(symbol);
  const name = companyName(d.company ?? d.quote, symbol);
  const s = d.summary;
  const q = d.quote;
  const fromHigh = isNum(s.price.value) && isNum(s.high52w.value) ? (1 - s.price.value / s.high52w.value) * 100 : null;
  return [{
    key: `overview:${symbol}`, title: `${name}: price and size`, page: path(symbol), asOf: q?.quoteTime, origin: YAHOO,
    summary: isNum(s.price.value)
      ? `${name} (${symbol}) last traded at ${inr(s.price.value)}${isNum(q?.changePct) ? `, ${move(q.changePct)} on the day` : ''}, and the whole company is worth ${inr(s.marketCap.value) ?? 'an unknown amount'}.`
      : `ECONEX has no share price for ${name} (${symbol}).`,
    lines: lines(`Business type: ${d.company?.sector ?? 'not known'}${d.company?.industry ? ` (${d.company.industry})` : ''}`,
      isNum(s.price.value) && `Share price: ${inr(s.price.value)} (${s.price.basis.toLowerCase()})`,
      isNum(q?.changePct) && `Change on the day: ${move(q.changePct)}`, isNum(s.marketCap.value) && `Market cap: ${inr(s.marketCap.value)}`,
      isNum(s.high52w.value) && `52-week range: ${inr(s.low52w.value)} to ${inr(s.high52w.value)}`, isNum(fromHigh) && `Below its 52-week high by: ${num(fromHigh)}%`,
      isNum(s.pe.value) ? `P/E: ${num(s.pe.value)} (you pay ${inr(Number(s.pe.value.toFixed(1)))} for each ₹1 of yearly profit)` : `P/E: not available (${s.pe.basis})`,
      isNum(s.dividendYield.value) && `Dividend yield: ${ratioPct(s.dividendYield.value)}`, isNum(s.roe.value) && `ROE: ${ratioPct(s.roe.value)} (${d.fiscalYear})`,
      isNum(s.roce.value) && !s.roce.notMeaningful && `ROCE: ${ratioPct(s.roce.value)} (${d.fiscalYear})`),
  }];
}

async function company_esg({ symbol }) {
  const { data: d } = await esg.getCompany(symbol);
  const name = companyName(d.company, symbol);
  if (!d.hasData) {
    return [{ key: `esg:${symbol}`, title: `${name}: ESG`, page: path(symbol), origin: FILING, gap: true,
      summary: `ECONEX has no ESG score for ${name}: no BRSR report of the company is loaded.`, lines: [] }];
  }
  const l = d.latest;
  const raw = d.reported?.raw ?? {};
  const prev = d.reported?.previousRaw ?? {};
  const items = (l.indicatorScores ?? []).filter((i) => isNum(i.percentile) && INDICATOR[i.key]).sort((a, b) => b.percentile - a.percentile);
  const say = (i) => `${INDICATOR[i.key][0]} ${value(i.value, INDICATOR[i.key][1])} (better than about ${num(i.percentile, 0)}% of the companies it is compared with)`;
  const strong = items.slice(0, 3).filter((i) => i.percentile >= 50);
  const weak = items.slice(-3).reverse().filter((i) => i.percentile < 50);
  const scope = isNum(raw.scope1Emissions) && isNum(raw.scope2Emissions) ? raw.scope1Emissions + raw.scope2Emissions : null;
  const scopePrev = isNum(prev.scope1Emissions) && isNum(prev.scope2Emissions) ? prev.scope1Emissions + prev.scope2Emissions : null;
  const was = (now, before) => (isNum(now) && isNum(before) && before > 0 ? ` (${move((now / before - 1) * 100)} on the year before)` : '');
  const rel = d.reliability;
  const suspect = new Set(l.excludedIndicators ?? []); // the filed number looks impossible: say so, never quote it
  const figure = (key, label, v, before, unit) => {
    if (suspect.has(key)) return `${label}: not shown, because the number in the filing looks like a unit mistake`;
    return isNum(v) && `${label}: ${num(v, 0)} ${unit}${was(v, before)}`;
  };
  const named = (keys) => list(keys.map((k) => INDICATOR[k]?.[0] ?? k));
  const unscored = (l.missingIndicators ?? []).filter((k) => isNum(raw[PLAIN_FIGURE[k]]) && !suspect.has(k));
  const missing = (l.missingIndicators ?? []).filter((k) => !unscored.includes(k) && !suspect.has(k));
  return [{
    key: `esg:${symbol}`, title: `${name}: ESG score`, page: path(symbol), asOf: l.periodEnd, asOfLabel: `${l.fiscalYear} report`, origin: FILING,
    summary: l.rated && isNum(l.esgScore)
      ? `${name} has an ESG score of ${num(l.esgScore)} out of 100 (50 is about average), rank ${l.rank} of ${l.rankOf} rated companies (${l.fiscalYear} report).`
      : `${name} is not rated on ESG${l.notRatedReason ? `: ${l.notRatedReason}` : ', because too much of its data is missing'}.`,
    lines: lines(isNum(l.esgScore) && `ESG score: ${num(l.esgScore)} out of 100 (50 is about average)`, isNum(l.rank) && `Rank: ${l.rank} of ${l.rankOf}`,
      Object.entries(PILLAR).map(([p, label]) => isNum(l.pillars?.[p]?.adjusted) && `${label} score: ${num(l.pillars[p].adjusted)}`),
      strong.map((i) => `Strong point: ${say(i)}`), weak.map((i) => `Weak point: ${say(i)}`),
      figure('ghgIntensity', 'Scope 1 and 2 emissions', scope, scopePrev, 'tonnes CO2e'), figure('energyIntensity', 'Energy used', raw.energyTotal, prev.energyTotal, 'GJ'),
      figure('waterIntensity', 'Water withdrawn', raw.waterWithdrawal, prev.waterWithdrawal, 'kL'), figure('wasteIntensity', 'Waste generated', raw.wasteGenerated, prev.wasteGenerated, 'tonnes'),
      isNum(raw.employeesTotal) && `People employed: ${num(raw.employeesTotal, 0)}${isNum(raw.employeesWomen) ? `, of whom ${num(raw.employeesWomen, 0)} are women` : ''}`,
      isNum(raw.fatalities) && `Work-related deaths reported: ${num(raw.fatalities, 0)}`, isNum(raw.finesPenalties) && `Fines or penalties reported: ${num(raw.finesPenalties, 0)}`,
      isNum(raw.dataBreaches) && `Customer data breaches reported: ${num(raw.dataBreaches, 0)}`,
      rel && `Data reliability: ${rel.band} (${num(rel.reliabilityScore, 0)} out of 100)`,
      unscored.length > 0 && `Reported, but not counted in the score because a fair comparison between companies was not possible: ${named(unscored)}`,
      [...suspect].some((k) => !PLAIN_FIGURE[k]) && `Left out of the score until checked, because the filed number looks wrong: ${named([...suspect].filter((k) => !PLAIN_FIGURE[k]))}`,
      missing.length > 0 && `Missing from the report: ${named(missing)}`),
  }];
}

async function company_financials({ symbol }) {
  const r = await orNull(stock.getFinancials(symbol));
  if (!r) return [{ key: `fin:${symbol}`, title: `${symbol}: financials`, page: path(symbol), origin: YAHOO, gap: true, summary: `ECONEX has no financial statements for ${symbol}.`, lines: [] }];
  const { data: d, meta } = r;
  const y = d.years.find((x) => x.isLatest) ?? d.years[0];
  const money = (v) => (d.currency === 'INR' ? inr(v) : isNum(v) ? `${d.currency} ${num(v / 1e9, 2)} billion` : null);
  const name = companyName(await Company.findOne({ symbol }, { name: 1 }).lean(), symbol);
  const x = y.ratios ?? {};
  const fq = d.financialQuality;
  const profit = y.raw?.netIncome;
  const peer = (k) => (isNum(fq?.inputs?.[k]?.peerMedian) ? fq.inputs[k].peerMedian : null);
  return [{
    key: `fin:${symbol}`, title: `${name}: financial results`, page: path(symbol), asOf: y.periodEnd, asOfLabel: y.fiscalYear, origin: 'Company annual statements, via Yahoo Finance', note: meta.note,
    summary: isNum(profit)
      ? `In ${y.fiscalYear} ${name} made a ${profit >= 0 ? 'profit' : 'loss'} of ${money(Math.abs(profit))}${isNum(y.raw.revenue) ? ` on revenue of ${money(y.raw.revenue)}` : ''}${isNum(x.netIncomeGrowth) ? `; the profit was ${move(x.netIncomeGrowth * 100)} on the year before` : ''}.`
      : `The ${y.fiscalYear} profit of ${name} is not available.`,
    lines: lines(isNum(y.raw?.revenue) && `Revenue: ${money(y.raw.revenue)}${isNum(x.revenueGrowth) ? `, ${move(x.revenueGrowth * 100)} on the year before` : ''}`,
      isNum(profit) && `Net ${profit >= 0 ? 'profit' : 'loss'}: ${money(Math.abs(profit))}`, isNum(x.netMargin) && `Profit kept from every ₹100 of sales: ${inr(Number((x.netMargin * 100).toFixed(1)))}`,
      isNum(x.revenueCagr3y) && `Revenue change a year over 3 years: ${move(x.revenueCagr3y * 100)}`,
      isNum(x.roe) && `ROE: ${ratioPct(x.roe)}${isNum(peer('roe')) ? ` (typical company of its type: ${ratioPct(peer('roe'))})` : ''}`,
      isNum(x.roce) && !y.notMeaningful?.includes('roce') && `ROCE: ${ratioPct(x.roce)}${isNum(peer('roce')) ? ` (typical company of its type: ${ratioPct(peer('roce'))})` : ''}`,
      isNum(x.debtToEquity) && `Debt for every ₹1 of shareholders’ money: ${inr(Number(x.debtToEquity.toFixed(2)))}${isNum(peer('debtToEquity')) ? ` (typical company of its type: ${inr(Number(peer('debtToEquity').toFixed(2)))})` : ''}`,
      isNum(x.pe) && `P/E on ${y.fiscalYear} profit: ${num(x.pe)}${isNum(peer('pe')) ? ` (typical company of its type: ${num(peer('pe'))})` : ''}`,
      isNum(x.dividendPayout) && x.dividendPayout > 0 && `Share of profit paid as dividends: ${ratioPct(x.dividendPayout, 0)}`,
      isNum(y.raw?.freeCashFlow) && `Free cash flow: ${money(y.raw.freeCashFlow)}`, isNum(fq?.score) && `Financial health score: ${num(fq.score)} out of 100 (50 is about average)`),
    table: d.years.length > 1 ? { caption: `${name}, yearly results`, columns: ['Year', 'Revenue', 'Net profit', 'ROE'],
      rows: d.years.slice(0, 4).map((v) => [v.fiscalYear, money(v.raw?.revenue) ?? '—', money(v.raw?.netIncome) ?? '—', ratioPct(v.ratios?.roe) ?? '—']) } : undefined,
  }];
}

async function company_returns({ symbol }) {
  const r = await orNull(stock.getBenchmark(symbol, '1Y'));
  const own = r?.data.lines.find((l) => l.role === 'stock');
  if (!isNum(own?.changePct)) return [{ key: `ret:${symbol}`, title: `${symbol}: past year`, page: path(symbol), origin: YAHOO, gap: true, summary: `ECONEX has no price history for ${symbol}.`, lines: [] }];
  const name = companyName(own, symbol);
  const nifty = r.data.lines.find((l) => l.role === 'market');
  const sector = r.data.lines.find((l) => l.role === 'sector');
  const first = r.data.points[0]?.date;
  return [{
    key: `ret:${symbol}`, title: `${name}: past year against the NIFTY 50`, page: path(symbol), asOf: r.meta.asOf, origin: YAHOO,
    summary: `Over the past year the ${name} share was ${move(own.changePct)}${isNum(nifty?.changePct) ? `, while the NIFTY 50 was ${move(nifty.changePct)}` : ''}. Past moves do not tell you what comes next.`,
    lines: lines(`${name} share, 1 year: ${move(own.changePct)} (₹10,000 would have become ${inr(Math.round(10000 * (1 + own.changePct / 100)))}, dividends not counted)`,
      isNum(nifty?.changePct) && `NIFTY 50, same period: ${move(nifty.changePct)}`, isNum(sector?.changePct) && `${sector.name}, same period: ${move(sector.changePct)}`, first && `Measured from ${day(first)}`),
  }];
}

const MOOD = { positive: 'good', negative: 'bad', neutral: 'neutral' };
async function company_news({ symbol }) {
  const { data: d } = await news.getCompany(symbol);
  const name = companyName(d, symbol);
  const since = Date.now() - 30 * 86400000;
  const recent = d.articles.filter((a) => new Date(a.seenAt) >= since);
  const count = (s) => recent.filter((a) => a.sentiment === s).length;
  if (!d.articles.length) {
    return [{ key: `news:${symbol}`, title: `${name}: news`, page: path(symbol), origin: 'ECONEX news collection', gap: true, summary: `ECONEX has not collected any news about ${name} itself yet. That does not mean nothing happened.`, lines: [] }];
  }
  const shown = (recent.length ? recent : d.articles).slice(0, 6);
  return [{
    key: `news:${symbol}`, title: `${name}: news`, page: path(symbol), asOf: d.articles[0].seenAt, origin: list(d.sources.map((s) => s.name)),
    summary: recent.length
      ? `In the last 30 days ECONEX collected ${recent.length} ${recent.length === 1 ? 'headline' : 'headlines'} about ${name}: ${count('positive')} good, ${count('neutral')} neutral and ${count('negative')} bad in tone.`
      : `There were no headlines about ${name} in the last 30 days; the newest one is from ${day(d.articles[0].seenAt)}.`,
    lines: shown.map((a) => `${day(a.seenAt)}, ${a.domain}: “${a.title}”${MOOD[a.sentiment] ? ` (tone: ${MOOD[a.sentiment]})` : ''}`),
    links: shown.map((a) => ({ title: a.title, url: a.url, by: a.domain, at: a.seenAt })), headlines: true,
  }];
}

async function company_greenwashing({ symbol }) {
  const r = await orNull(gw.getCompany(symbol));
  if (!r) return [{ key: `gw:${symbol}`, title: `${symbol}: green claims`, page: '/greenwashing', origin: FILING, gap: true, summary: `ECONEX has no analysis of the green claims of ${symbol}: no BRSR report text is loaded.`, lines: [] }];
  const d = r.data;
  const name = companyName(d, symbol);
  const s = d.summary;
  const review = d.claims.filter((c) => c.toReview).slice(0, 3);
  const against = s.checks?.not_supported ?? 0;
  return [{
    key: `gw:${symbol}`, title: `${name}: green claims to check`, page: '/greenwashing', asOfLabel: `${d.fiscalYear} report`, asOf: d.computedAt, origin: FILING,
    summary: `ECONEX found ${s.claims} environmental claims in the ${d.fiscalYear} report of ${name}. ${s.specific} give something concrete to check and ${s.toReview} are worth a closer look. This is a list of sentences to check, not proof of greenwashing.`,
    lines: lines(`Claims found: ${s.claims}`, `Concrete claims (with a number, year, baseline or outside check): ${s.specific}`, `Vague claims: ${s.vague}`, `Claims worth a closer look: ${s.toReview}`,
      `Claims that the company’s own reported figures contradict: ${against}`),
    quotes: review.map((c) => ({ text: c.text, where: sectionName(c.section), why: c.reviewReasons?.length ? `Why check it: ${list(c.reviewReasons)}` : null })),
  }];
}

async function company_estimates({ symbol }) {
  const r = await orNull(prediction.getCompanyPrediction(symbol));
  if (!r) return [{ key: `pred:${symbol}`, title: `${symbol}: estimates`, page: '/esg/prediction', origin: 'ECONEX models', gap: true, summary: `ECONEX has no estimates for ${symbol}.`, lines: [] }];
  const name = companyName(r.data, symbol);
  const label = { energy: ['Energy used', 'GJ'], emissions: ['Scope 1 and 2 emissions', 'tonnes CO2e'], water: ['Water withdrawn', 'kL'] };
  const rows = Object.entries(r.data.predictions).filter(([k, p]) => p.kind === 'estimate' && label[k]);
  return [{
    key: `pred:${symbol}`, title: `${name}: estimated figures`, page: '/esg/prediction', asOf: r.data.computedAt, origin: 'ECONEX models (Module 4)',
    summary: rows.length ? `Some environmental figures of ${name} are not in its report, so ECONEX shows estimates with a likely range.` : `${name} reported its own energy, emissions and water figures, so ECONEX does not estimate them.`,
    lines: lines(rows.map(([k, p]) => isNum(p.predicted ?? p.value) && `${label[k][0]}, estimate: ${num(p.predicted ?? p.value, 0)} ${label[k][1]}${isNum(p.low) && isNum(p.high) ? ` (likely between ${num(p.low, 0)} and ${num(p.high, 0)})` : ''}`),
      'ECONEX does not estimate ESG scores: no model could do it better than a simple average.'),
  }];
}

/** BRSR questions are long: "Details of …, along with …" is shortened to its subject. */
const sectionName = (s) => { const t = (s ?? '').replace(/^(Details of|Describe the|Description of|Disclosure of the|Desclosure of the)\s+/i, '').replace(/,? along with.*$/i, ''); return clip(t[0] ? t[0].toUpperCase() + t.slice(1) : 'Report text', 70); };
const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, s.lastIndexOf(' ', n))}…`);
async function company_report({ symbol, query }) {
  const [c, r] = await Promise.all([Company.findOne({ symbol }, { name: 1 }).lean(), searchReport(symbol, query)]);
  const name = companyName(c, symbol);
  const base = { key: `rep:${symbol}`, title: `${name}: what its report says`, page: path(symbol), origin: FILING, asOfLabel: r.fiscalYear ? `${r.fiscalYear} report` : null };
  if (!r.found) return [{ ...base, gap: true, summary: `ECONEX has no report text for ${name}.`, lines: [] }];
  if (!r.hits.length) return [{ ...base, gap: true, summary: `ECONEX searched the ${r.fiscalYear} BRSR report of ${name} and found nothing clear on this topic.`, lines: [] }];
  return [{ ...base, summary: `These are the parts of the ${r.fiscalYear} BRSR report of ${name} closest to your question, in the company’s own words.`, lines: [],
    quotes: r.hits.map((h) => ({ text: clip(h.text, 600), where: sectionName(h.section) })) }];
}

async function company_peers({ symbol }) {
  const { data: d, meta } = await companySvc.getPeers(symbol);
  const self = d.rows.find((r) => r.isSelf);
  const near = [self, ...d.rows.filter((r) => !r.isSelf).slice(0, 5)].filter(Boolean);
  const cells = (r) => [isNum(r.marketCapCr) ? inr(r.marketCapCr * 1e7) : '—', num(r.pe) ?? '—', ratioPct(r.roe) ?? '—', ratioPct(r.roce) ?? '—'];
  return [{
    key: `peers:${symbol}`, title: `${companyName(self, symbol)} and similar companies`, page: path(symbol), asOf: meta.asOf, origin: YAHOO,
    summary: `ECONEX follows ${d.rows.length} ${d.sector} companies. The largest next to ${companyName(self, symbol)} are ${list(near.slice(1, 5).map((r) => companyName(r, r.symbol)))}.`,
    lines: lines(near.map((r) => { const [cap, pe, roe] = cells(r); return `${companyName(r, r.symbol)}: market cap ${cap}, P/E ${pe}, ROE ${roe}`; }), isNum(d.median.pe) && `Typical P/E of the group: ${num(d.median.pe)}`, isNum(d.median.roe) && `Typical ROE of the group: ${ratioPct(d.median.roe)}`),
    table: { caption: 'Similar companies', columns: ['Company', 'Market cap', 'P/E', 'ROE', 'ROCE'], rows: near.map((r) => [companyName(r, r.symbol), ...cells(r)]) },
  }];
}

async function compare_companies({ symbols }) {
  const rows = await Promise.all(symbols.map(async (symbol) => {
    const [o, e, f, b] = await Promise.all([companySvc.getOverview(symbol), esg.getCompany(symbol), orNull(stock.getFinancials(symbol)), orNull(stock.getBenchmark(symbol, '1Y'))]);
    const y = f?.data.years.find((v) => v.isLatest) ?? f?.data.years[0];
    return { symbol, name: companyName(o.data.company ?? o.data.quote, symbol), s: o.data.summary, asOf: o.data.quote?.quoteTime, sector: o.data.company?.sector, esg: e.data.latest, y, currency: f?.data.currency,
      health: f?.data.financialQuality?.score, year: b?.data.lines.find((l) => l.role === 'stock')?.changePct };
  }));
  const money = (r) => (r.currency === 'INR' ? inr(r.y?.raw?.netIncome) : null);
  const pillar = (p) => (r) => num(r.esg?.pillars?.[p]?.adjusted);
  const measures = [
    ['ESG score (out of 100)', (r) => num(r.esg?.esgScore), (r) => r.esg?.esgScore, 'high'], ['Environment', pillar('E')], ['Social', pillar('S')], ['Governance', pillar('G')],
    ['Market cap', (r) => inr(r.s.marketCap.value), (r) => r.s.marketCap.value, 'large'], ['Yearly net profit', money], ['P/E', (r) => num(r.s.pe.value)],
    ['ROE', (r) => ratioPct(r.s.roe.value), (r) => r.s.roe.value, 'high'], ['Debt for every ₹1 of shareholders’ money', (r) => inr(isNum(r.y?.ratios?.debtToEquity) ? Number(r.y.ratios.debtToEquity.toFixed(2)) : null), (r) => r.y?.ratios?.debtToEquity, 'low'],
    ['Financial health (out of 100)', (r) => num(r.health), (r) => r.health, 'high'], ['Share price, past year', (r) => move(r.year), (r) => r.year, 'high'],
  ].filter(([, text]) => rows.some((r) => text(r)));
  const winner = (get, way) => {
    const known = rows.filter((r) => isNum(get(r)));
    if (known.length !== rows.length) return null;
    const sorted = [...known].sort((a, b) => (way === 'low' ? get(a) - get(b) : get(b) - get(a)));
    return get(sorted[0]) === get(sorted[1]) ? null : sorted[0].name;
  };
  const points = [['the higher ESG score', 'ESG score (out of 100)'], ['the better ROE', 'ROE'], ['less debt for its size', 'Debt for every ₹1 of shareholders’ money'], ['the better share price move over the past year', 'Share price, past year']]
    .map(([text, label]) => { const m = measures.find(([l]) => l === label); const w = m && winner(m[2], m[3]); return w && `${w} has ${text}`; }).filter(Boolean);
  return [{
    key: `cmp:${symbols.join(',')}`, title: `${list(rows.map((r) => r.name))} side by side`, page: symbols.length >= 2 ? `/esg/compare?symbols=${symbols.map(encodeURIComponent).join(',')}` : path(symbols[0]), asOf: rows[0].asOf, origin: 'ECONEX ESG scores, annual statements and prices',
    summary: `${points.length ? `${points.join('; ')}.` : 'ECONEX does not have enough of the same figures to name a leader.'}${new Set(rows.map((r) => r.sector)).size > 1 ? ' They are different types of business, so compare them with care.' : ''}`,
    lines: rows.flatMap((r) => measures.map(([label, text]) => `${r.name}, ${label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}: ${text(r) ?? 'not available'}`)),
    table: { caption: 'Side by side', columns: ['', ...rows.map((r) => r.name)], rows: measures.map(([label, text]) => [label, ...rows.map((r) => text(r) ?? '—')]) },
  }];
}

async function esg_ranking({ sector, order = 'desc', pillar = null }) {
  const { data: d, meta } = await esg.getRankings({ sector: sector ?? undefined, sort: pillar ?? 'esgScore', order, include: 'rated', page: 1, limit: 8 });
  const what = pillar ? `${PILLAR[pillar]} score` : 'ESG score';
  const get = (i) => (pillar ? i.pillars[pillar]?.adjusted : i.esgScore);
  const title = `${order === 'asc' ? 'Lowest' : 'Highest'} ${what}${sector ? `, ${sector}` : ''}`;
  if (!d.items.length) return [{ key: `rank:${sector}:${order}:${pillar}`, title, page: '/esg', origin: FILING, gap: true, summary: `ECONEX has no rated ${sector ?? ''} companies.`, lines: [] }];
  const top = d.items.slice(0, 3);
  return [{
    key: `rank:${sector}:${order}:${pillar}`, title, page: '/esg', asOf: meta.asOf, origin: FILING,
    summary: `Of the ${d.total} rated ${sector ? `${sector} ` : ''}companies, the ${order === 'asc' ? 'lowest' : 'highest'} ${what}${top.length > 1 ? 's belong' : ' belongs'} to ${list(top.map((i) => `${companyName(i, i.symbol)} (${num(get(i))})`))}.`,
    lines: d.items.map((i, n) => `${n + 1}. ${companyName(i, i.symbol)} (${i.sector}): ${what} ${num(get(i))} out of 100`),
    table: { caption: title, columns: ['Company', 'Business type', 'ESG', 'E', 'S', 'G'], rows: d.items.map((i) => [companyName(i, i.symbol), i.sector, ...[i.esgScore, i.pillars.E?.adjusted, i.pillars.S?.adjusted, i.pillars.G?.adjusted].map((v) => num(v) ?? '—')]) },
    companies: d.items.map((i) => i.symbol),
  }];
}

async function esg_sectors() {
  const { data: d, meta } = await esg.getSectorSummary();
  const rows = d.items.filter((s) => isNum(s.median));
  const big = rows.filter((s) => s.rated >= 5);
  const use = big.length >= 2 ? big : rows;
  return [{
    key: 'esg-sectors', title: 'ESG by business type', page: '/esg/sectors', asOf: meta.asOf, origin: FILING,
    summary: `Among business types with at least 5 rated companies, ${use[0].sector} has the highest typical ESG score (${num(use[0].median)}) and ${use.at(-1).sector} the lowest (${num(use.at(-1).median)}).`,
    lines: rows.map((s) => `${s.sector}: typical ESG score ${num(s.median)} (${s.rated} rated; best ${companyName(s.best, '')} ${num(s.best.esgScore)})`),
    table: { caption: 'Typical (median) ESG score by business type', columns: ['Business type', 'Rated', 'ESG', 'E', 'S', 'G'], rows: rows.map((s) => [s.sector, String(s.rated), ...[s.median, s.pillars.E, s.pillars.S, s.pillars.G].map((v) => num(v) ?? '—')]) },
  }];
}

const SCREEN = {
  marketCap: ['market cap', (r) => inr(r.v), ['largest', 'smallest']], pe: ['P/E', (r) => num(r.v), ['highest', 'lowest']], roe: ['ROE', (r) => ratioPct(r.v), ['highest', 'lowest']], roce: ['ROCE', (r) => ratioPct(r.v), ['highest', 'lowest']],
  dividendYield: ['dividend yield', (r) => ratioPct(r.v), ['highest', 'lowest']], debtToEquity: ['debt for every ₹1 of shareholders’ money', (r) => inr(Number(r.v.toFixed(2))), ['highest', 'lowest']], netMargin: ['profit margin', (r) => ratioPct(r.v), ['highest', 'lowest']],
  revenueGrowth: ['revenue growth', (r) => move(r.v * 100), ['strongest', 'weakest']], financialQuality: ['financial health score', (r) => `${num(r.v)} out of 100`, ['highest', 'lowest']],
};
const NOTE = { pe: 'A low P/E can mean a bargain, a company in trouble, or a one-time profit.', dividendYield: 'A very high yield can simply mean the share price has fallen a lot.', debtToEquity: 'Banks and lenders are left out: borrowing is their business.', roe: 'A very high ROE can come from heavy borrowing.',
  roce: 'Banks and lenders are left out: ROCE does not fit their business.' };

async function screenRows() {
  return getOrSet('m10:screen', 1800, async () => {
    const [quotes, statements, stats] = await Promise.all([
      Quote.find({ kind: 'stock' }, { _id: 0, symbol: 1, name: 1, sector: 1, marketCap: 1, quoteTime: 1 }).lean(),
      FinancialFundamental.find({ source: 'econex_statements', isLatest: true }, { _id: 0, symbol: 1, ratios: 1, peTtm: 1, notMeaningful: 1, 'financialQuality.score': 1 }).lean(),
      FinancialFundamental.find({ source: 'yahoo_key_statistics' }, { _id: 0, symbol: 1, 'metrics.dividendYield': 1, asOf: 1 }).sort({ asOf: -1 }).lean(),
    ]);
    return quotes.map((q) => {
      const st = statements.find((s) => s.symbol === q.symbol);
      const r = st?.ratios ?? {};
      const bad = new Set(st?.notMeaningful ?? []);
      return { symbol: q.symbol, name: companyName(q, q.symbol), sector: q.sector, at: q.quoteTime, marketCap: q.marketCap, pe: st?.peTtm ?? r.pe, roe: r.roe, roce: bad.has('roce') ? null : r.roce, netMargin: r.netMargin,
        debtToEquity: bad.has('debtToEquity') || ['Banking', 'Financial Services', 'Insurance'].includes(q.sector) ? null : r.debtToEquity, revenueGrowth: r.revenueGrowth,
        financialQuality: st?.financialQuality?.score, dividendYield: stats.find((s) => s.symbol === q.symbol)?.metrics?.dividendYield };
    });
  });
}

async function stock_screen({ metric = 'marketCap', order = 'desc', sector = null }) {
  const [label, show, [hi, lo]] = SCREEN[metric];
  const rows = (await screenRows()).filter((r) => isNum(r[metric]) && (!sector || r.sector === sector) && !(metric === 'pe' && r.pe <= 0)).map((r) => ({ ...r, v: r[metric] }))
    .sort((a, b) => (order === 'asc' ? a.v - b.v : b.v - a.v));
  const word = order === 'asc' ? lo : hi;
  const title = `${word[0].toUpperCase()}${word.slice(1)} ${label}${sector ? `, ${sector}` : ''}`;
  if (!rows.length) return [{ key: `screen:${metric}:${sector}`, title, page: '/stocks', origin: YAHOO, gap: true, summary: `ECONEX has no ${label} figures for ${sector ?? 'these companies'}.`, lines: [] }];
  const top = rows.slice(0, 8);
  return [{
    key: `screen:${metric}:${order}:${sector}`, title, page: '/stocks', asOf: top[0].at, origin: 'Annual statements and prices, via Yahoo Finance', note: NOTE[metric],
    summary: `Of the ${rows.length} ${sector ? `${sector} ` : ''}companies with this figure, the ${word} ${label}: ${list(top.slice(0, 3).map((r) => `${r.name} (${show(r)})`))}.${NOTE[metric] ? ` ${NOTE[metric]}` : ''}`,
    lines: top.map((r, i) => `${i + 1}. ${r.name} (${r.sector}): ${label} ${show(r)}`),
    table: { caption: title, columns: ['Company', 'Business type', label[0].toUpperCase() + label.slice(1)], rows: top.map((r) => [r.name, r.sector, show(r)]) }, companies: top.map((r) => r.symbol),
  }];
}

async function market_today() {
  const { data: d, meta } = await market.getOverview();
  const idx = (s) => d.indices.find((i) => i.symbol === s);
  const [nifty, sensex] = [idx('^NSEI'), idx('^BSESN')];
  const b = d.breadth;
  const row = (r) => `${companyName(r, r.symbol)} ${move(r.changePct)}`;
  const sectors = [...(d.sectors ?? [])].filter((s) => isNum(s.avgChangePct)).sort((x, y) => y.avgChangePct - x.avgChangePct);
  return [{
    key: 'market', title: 'The market on the last trading day', page: '/market', asOf: nifty?.quoteTime ?? meta.asOf, origin: YAHOO,
    summary: `On ${day(nifty?.quoteTime ?? meta.asOf)} the NIFTY 50 was ${move(nifty?.changePct, 2)} at ${num(nifty?.last, 0)}. Of the ${b.total} companies ECONEX follows, ${b.advances} rose and ${b.declines} fell.`,
    lines: lines(nifty && `NIFTY 50: ${num(nifty.last, 0)}, ${move(nifty.changePct, 2)}`, sensex && `SENSEX: ${num(sensex.last, 0)}, ${move(sensex.changePct, 2)}`, `Shares up: ${b.advances}; shares down: ${b.declines}`,
      d.gainers.length > 0 && `Biggest rises: ${d.gainers.map(row).join('; ')}`, d.losers.length > 0 && `Biggest falls: ${d.losers.map(row).join('; ')}`,
      sectors.length > 1 && `Best business type: ${sectors[0].sector}, average ${move(sectors[0].avgChangePct)}`, sectors.length > 1 && `Weakest business type: ${sectors.at(-1).sector}, average ${move(sectors.at(-1).avgChangePct)}`,
      isNum(d.volatility?.indiaVix) && `India VIX (the market’s worry meter): ${num(d.volatility.indiaVix)}`),
  }];
}

async function news_latest({ sector = null }) {
  const rows = await getOrSet(`m10:news:${sector ?? ''}`, 600, () => NewsItem.find(sector ? { 'sectors.sector': sector } : { 'sectors.0': { $exists: true } },
    { _id: 0, title: 1, url: 1, domain: 1, publishedAt: 1, sentiment: 1, provider: 1, region: 1, sectors: 1 }).sort({ publishedAt: -1 }).limit(20).lean()
    .then((found) => found.filter((r) => /^[\u0000-\u024F\u2000-\u20CF]+$/.test(r.title)).slice(0, 8))); // headlines in other scripts are left out
  const title = sector ? `Latest ${sector} news` : 'Latest business news';
  if (!rows.length) return [{ key: `feed:${sector}`, title, page: '/news', origin: 'ECONEX news collection', gap: true, summary: `ECONEX has not collected any ${sector ?? 'business'} news yet.`, lines: [] }];
  const tone = (r) => (sector ? r.sectors.find((s) => s.sector === sector)?.sentiment : r.sentiment);
  return [{
    key: `feed:${sector}`, title, page: sector ? `/news?sector=${encodeURIComponent(sector)}` : '/news', asOf: rows[0].publishedAt, origin: list([...new Set(rows.map((r) => ({ gdelt: 'GDELT', finnhub: 'Finnhub', marketaux: 'Marketaux' }[r.provider] ?? origin(r.provider))))]),
    summary: `These are the newest ${sector ? `${sector} ` : 'business '}headlines ECONEX has collected; the latest is from ${day(rows[0].publishedAt)}.`,
    lines: rows.map((r) => `${day(r.publishedAt)}, ${r.domain}: “${r.title}”${MOOD[tone(r)] ? ` (tone: ${MOOD[tone(r)]})` : ''}`), links: rows.map((r) => ({ title: r.title, url: r.url, by: r.domain, at: r.publishedAt })), headlines: true,
  }];
}

const SECTOR_MOOD = { good: 'mostly good', bad: 'mostly bad', mixed: 'mixed', too_few: 'too few headlines to say' };
async function news_sectors({ sectors = null }) {
  const { data: d } = await news.getSectorImpact({ days: 5 });
  const base = { key: `impact:${sectors ?? ''}`, title: 'News mood and share prices by business type', page: '/news/impact', origin: 'ECONEX news collection and prices' };
  if (!d) return [{ ...base, gap: true, summary: 'ECONEX has no sector news yet.', lines: [] }];
  const all = d.sectors.filter((s) => s.sector !== 'Whole market');
  const rows = (sectors?.length ? all.filter((s) => sectors.includes(s.sector)) : all).filter((s) => s.newsCount > 0);
  if (!rows.length) return [{ ...base, gap: true, summary: `ECONEX collected no headlines about ${sectors ? list(sectors) : 'any business type'} in this period.`, lines: [] }];
  const say = (s) => `${s.sector}: ${s.newsCount} headlines, mood ${SECTOR_MOOD[s.mood]}${isNum(s.relativePct) ? `; its shares were ${move(s.movePct)}, the NIFTY 50 was ${move(s.marketPct)}` : ''}`;
  const good = rows.filter((s) => s.mood === 'good').map((s) => s.sector);
  const bad = rows.filter((s) => s.mood === 'bad').map((s) => s.sector);
  const period = `From ${day(d.from)} to ${day(d.to)}`;
  return [{
    ...base, asOf: d.to,
    summary: sectors?.length ? `${period}: ${rows.map(say).join('. ')}. This shows what happened on the same days, not that the news caused the move.`
      : `${period}, the news was mostly good for ${good.length ? list(good) : 'no business type'}; it was mostly bad for ${bad.length ? list(bad) : 'no business type'}. This does not mean the news moved the prices.`,
    lines: rows.slice(0, 12).map(say),
    ...(sectors?.length ? { links: rows[0].headlines.map((h) => ({ title: h.title, url: h.url, by: h.domain, at: h.publishedAt })) } : {}),
  }];
}

async function report_search({ query, sector = null }) {
  const allowed = sector ? new Set((await Company.find({ sector }, { symbol: 1 }).lean()).map((c) => c.symbol)) : null;
  const r = await searchAllReports(query, 6, allowed);
  const base = { key: `find:${query}`, title: 'Found in company reports', page: '/greenwashing', origin: FILING };
  if (!r.available) return [{ ...base, gap: true, summary: 'The search over all reports is not available right now. Ask about one company by name instead.', lines: [] }];
  if (!r.hits.length) return [{ ...base, gap: true, summary: `ECONEX searched ${r.companies} company reports and found nothing clear on this topic.`, lines: [] }];
  const names = Object.fromEntries((await Company.find({ symbol: { $in: r.hits.map((h) => h.symbol) } }, { symbol: 1, name: 1 }).lean()).map((c) => [c.symbol, companyName(c, c.symbol)]));
  return [{ ...base, summary: `ECONEX searched ${r.companies} company reports. The closest passages come from ${list(r.hits.slice(0, 4).map((h) => names[h.symbol]))}. Other companies may do this too and word it differently.`, lines: [],
    quotes: r.hits.map((h) => ({ text: clip(h.text, 420), where: `${names[h.symbol]}, ${h.fiscalYear} report`, symbol: h.symbol })), companies: r.hits.map((h) => h.symbol) }];
}

async function explain({ query }) {
  const hits = await searchKnowledge(query, 3);
  const named = hits.filter((h) => h.named);
  const use = named.length ? [...named, ...hits.filter((h) => !h.named && h.score >= 0.5)].slice(0, 3) : hits.filter((h) => h.score >= KNOWLEDGE_MATCH).slice(0, 2);
  return use.map((h) => ({ key: `know:${h.key}`, title: h.key.startsWith('page:') ? 'How ECONEX works' : `Meaning: ${h.title}`, page: h.page, origin: 'ECONEX explanations', summary: h.text, lines: [], score: h.score }));
}

const pct0 = (v) => ratioPct(v, 0);
async function test_results() {
  const [m, i, p, r, pf] = await Promise.all([news.getModels(), news.getImpact(), prediction.getOverview(), reco.getEvaluation(), portfolio.evaluation()]);
  const out = [];
  const best = m.data?.models.find((x) => x.selected);
  const rec = i.data?.sectorRecord;
  if (best || rec) {
    const same = rec?.sameDay;
    const next = rec?.nextDay;
    out.push({ key: 'test:news', title: 'How the news model was tested', page: '/news/impact', origin: 'ECONEX tests (Modules 6 and 7)', asOf: m.meta?.trainedAt,
      summary: `${best ? `The news model read the tone of unseen headlines correctly ${pct0(best.results.test.accuracy)} of the time. ` : ''}${next ? `News did not help predict the next day: good or bad sector news and the next day’s move pointed the same way in ${next.same} of ${next.cases} cases, about what chance would give.` : ''}`,
      lines: lines(best && `Model used: ${best.label}`, best && isNum(best.results.test.macroF1) && `Average F1 score on unseen headlines: ${num(best.results.test.macroF1, 2)} (1 is perfect)`,
        isNum(same?.same) && `Same day: news mood and price move pointed the same way in ${same.same} of ${same.cases} cases (${pct0(same.same / same.cases)}; chance: ${pct0(same.byChance)})`,
        isNum(next?.same) && `Next day: ${next.same} of ${next.cases} cases (${pct0(next.same / next.cases)}; chance: ${pct0(next.byChance)})`) });
  }
  if (p.data) {
    const ok = p.data.targets.filter((t) => t.predictable).map((t) => t.label.toLowerCase());
    const not = p.data.targets.filter((t) => !t.predictable).map((t) => t.label);
    out.push({ key: 'test:esg', title: 'How the ESG prediction was tested', page: '/esg/prediction', origin: 'ECONEX tests (Module 4)', asOf: p.meta.trainedAt,
      summary: 'ESG scores could not be predicted from financial data better than by simply using the average company, so ECONEX does not show predicted ESG scores.',
      lines: lines(ok.length > 0 && `Can be estimated roughly: ${list(ok)}`, not.length > 0 && `Could not be predicted: ${list(not)}`) });
  }
  if (r.data?.pastData) {
    const b = r.data.pastData;
    const says = Object.entries(b.profiles).map(([k, v]) => `${k} profile ${move(v.hybrid.perYear * 100)} a year against ${move(v.all.perYear * 100)} for all companies`);
    out.push({ key: 'test:reco', title: 'How the recommendations were tested', page: '/recommendations', origin: 'ECONEX tests (Module 8)', asOf: r.meta.testedAt,
      summary: `There is no reliable evidence that the recommendations beat the market. They show which companies fit a profile, not which ones will rise. The test covers only ${b.quarters} quarters.`,
      lines: lines(`Test period: ${day(b.from)} to ${day(b.to)}`, says.map((x) => `In the test, ${x}`)) });
  }
  if (pf.data) {
    const by = Object.fromEntries(pf.data.methods.map((x) => [x.model, x.results.all]));
    if (by.min_risk && by.equal) {
      out.push({ key: 'test:pf', title: 'How the portfolio methods were tested', page: '/portfolios/new', origin: 'ECONEX tests (Module 9)',
        summary: `In a test on ${pf.data.info.months} past months, the lowest-risk mix was calmer than an equal split (${pct0(by.min_risk.volatility)} against ${pct0(by.equal.volatility)} ups and downs a year), but not clearly more profitable.`,
        lines: lines(`Worst fall, lowest risk: ${pct0(Math.abs(by.min_risk.worstFall))}`, `Worst fall, equal split: ${pct0(Math.abs(by.equal.worstFall))}`, by.nifty50 && `Worst fall, NIFTY 50: ${pct0(Math.abs(by.nifty50.worstFall))}`) });
    }
  }
  return out;
}

async function coverage() {
  const [universe, r, n, s, from] = await Promise.all([Company.countDocuments({ inUniverse: true }), esg.getSectorSummary(), NewsItem.estimatedDocumentCount(), Quote.findOne({ kind: 'stock' }, { quoteTime: 1 }).sort({ quoteTime: -1 }).lean(), NewsItem.distinct('provider')]);
  const c = r.data.coverage;
  return [{
    key: 'coverage', title: 'What ECONEX covers', page: '/system', asOf: s?.quoteTime, origin: 'ECONEX database',
    summary: `ECONEX follows ${universe} large Indian companies listed on the NSE. ${c.rated} of them have an ESG score, taken from their own BRSR reports.`,
    lines: lines(`Companies followed: ${universe}`, `Companies with an ESG score: ${c.rated}`, `News articles collected: ${num(n, 0)}`, s?.quoteTime && `Prices are from ${day(s.quoteTime)} (daily closing prices, delayed)`,
      'Prices and annual statements: Yahoo Finance', 'ESG: BRSR reports that companies file with SEBI', from.length > 0 && `News: ${list(from.sort().map((p) => ({ gdelt: 'GDELT', finnhub: 'Finnhub', marketaux: 'Marketaux' }[p] ?? p)))}`),
  }];
}

// ── The user's own data. Used only for the signed-in user, and marked `personal` so it follows the privacy rules. ──
const mine = (s) => ({ personal: true, origin: 'Your ECONEX account', ...s });

async function my_portfolios(_args, { userId }) {
  const { data } = await portfolio.list(userId);
  if (!data.portfolios.length) return [mine({ key: 'me:pf', title: 'Your portfolios', page: '/portfolios', gap: true, summary: 'You have not saved a portfolio yet. You can build one in the Portfolio Optimizer.', lines: [] })];
  return data.portfolios.slice(0, 3).map((p, i) => {
    const rows = p.holdings.filter((h) => isNum(h.value)).sort((a, b) => b.value - a.value);
    const alias = `Portfolio ${String.fromCharCode(65 + i)}`; // the real name is put back after the AI has answered
    const share = (h) => (isNum(p.valueNow) && p.valueNow > 0 ? h.value / p.valueNow : null);
    return mine({
      key: `me:pf:${p._id}`, title: alias, alias, realName: p.name, page: `/portfolios/${p._id}`, asOfLabel: `followed since ${day(p.startedOn)}`,
      summary: isNum(p.valueNow) ? `${alias} is worth ${inr(Math.round(p.valueNow))} now, ${move(p.change * 100)} since ${day(p.startedOn)} (dividends not counted). It holds ${p.holdings.length} ${p.holdings.length === 1 ? 'company' : 'companies'}.`
        : `${alias} holds ${p.holdings.length} companies, but a price is missing, so its value is not known.`,
      lines: lines(isNum(p.valueNow) && `Value now: ${inr(Math.round(p.valueNow))}`, `Value when saved: ${inr(Math.round(p.valueAtStart))}`, `Cash: ${inr(Math.round(p.cash))}`,
        rows.slice(0, 12).map((h) => `${companyName(h, h.symbol)}: ${h.shares} ${h.shares === 1 ? 'share' : 'shares'}, ${inr(Math.round(h.value))}${isNum(share(h)) ? ` (${ratioPct(share(h))} of the portfolio)` : ''}${isNum(h.change) ? `, ${move(h.change * 100)} since saved` : ''}`)),
      table: { caption: alias, columns: ['Company', 'Shares', 'Value', 'Since saved'], rows: rows.slice(0, 12).map((h) => [companyName(h, h.symbol), String(h.shares), inr(Math.round(h.value)), move(h.change * 100) ?? '—']) },
    });
  });
}

async function my_watchlist(_args, { userId }) {
  const { data, meta } = await watchlist.getWatchlist(userId);
  if (!data.items.length) return [mine({ key: 'me:wl', title: 'Your watchlist', page: '/watchlist', gap: true, summary: 'Your watchlist is empty. Press the star next to a company to add it.', lines: [] })];
  const rows = data.items.filter((i) => i.quote);
  const sorted = [...rows].filter((i) => isNum(i.quote.changePct)).sort((a, b) => b.quote.changePct - a.quote.changePct);
  const n = (i) => companyName(i.quote, i.symbol);
  return [mine({ key: 'me:wl', title: 'Your watchlist', page: '/watchlist', asOf: meta.asOf,
    summary: `You follow ${data.items.length} ${data.items.length === 1 ? 'company' : 'companies'}.${sorted.length > 1 ? ` On the last trading day ${n(sorted[0])} did best (${move(sorted[0].quote.changePct)}) and ${n(sorted.at(-1))} did worst (${move(sorted.at(-1).quote.changePct)}).` : ''}`,
    lines: rows.slice(0, 15).map((i) => `${n(i)}: ${inr(i.quote.last)}, ${move(i.quote.changePct)} on the day`) })];
}

const WORDS = { goal: { growth: 'growth', income: 'regular income', safety: 'safety' } };
async function my_profile(_args, { userId }) {
  const { data } = await investor.getProfile(userId);
  if (!data.profile) return [mine({ key: 'me:profile', title: 'Your investor profile', page: '/onboarding', gap: true, summary: 'You have not filled in your investor profile yet. It takes a minute and gives you a risk level.', lines: [] })];
  const { risk, profile: p } = data;
  const why = { horizon: 'because you need the money within 3 years', capacity: 'decided by how much risk you can afford to take', willingness: 'decided by how much risk you are comfortable with', both: 'decided equally by what you can afford and what you are comfortable with' }[risk.decidedBy];
  return [mine({ key: 'me:profile', title: 'Your investor profile', page: '/onboarding', summary: `Your risk level is ${risk.level}, ${why}.`,
    lines: lines(`Risk you can afford: ${risk.capacity.score} points`, `Risk you are comfortable with: ${risk.willingness.score} points`, p.goal && `Goal: ${WORDS.goal[p.goal] ?? p.goal}`, isNum(p.minEsg) && `Lowest ESG score you accept: ${p.minEsg}`,
      p.preferredSectors?.length > 0 && `Business types you prefer: ${list(p.preferredSectors)}`, p.avoidedSectors?.length > 0 && `Business types you avoid: ${list(p.avoidedSectors)}`) })];
}

async function my_recommendations(_args, { userId }) {
  const r = await reco.getRecommendations(userId);
  if (!r.data) return [mine({ key: 'me:reco', title: 'Companies that match you', page: '/onboarding', gap: true, summary: 'ECONEX needs your investor profile first. Fill it in and it will list companies that match your answers.', lines: [] })];
  const items = (r.data.methods.hybrid ?? Object.values(r.data.methods)[0] ?? []).slice(0, 6);
  if (!items.length) return [mine({ key: 'me:reco', title: 'Companies that match you', page: '/recommendations', gap: true, summary: 'No company passes all the limits in your profile.', lines: [] })];
  return [mine({ key: 'me:reco', title: 'Companies that match you', page: '/recommendations', asOf: r.meta.asOf,
    summary: `For your ${r.data.riskLevel} profile the closest matches are ${list(items.slice(0, 4).map((i) => companyName(i, i.symbol)))}. A match means the company fits your answers; it is not a prediction and not an instruction to buy.`,
    lines: items.map((i, n) => `${n + 1}. ${companyName(i, i.symbol)}${i.sector ? ` (${i.sector})` : ''}`), companies: items.map((i) => i.symbol) })];
}

const ALL = { company_overview, company_esg, company_financials, company_returns, company_news, company_greenwashing, company_estimates, company_report, company_peers, compare_companies, esg_ranking, esg_sectors, stock_screen, market_today,
  news_latest, news_sectors, report_search, explain, test_results, coverage, my_portfolios, my_watchlist, my_profile, my_recommendations };

/** Runs the planned tools. One failing tool never loses the answer: it becomes a gap the reader is told about. */
export async function runTools(calls, ctx, onError = () => {}) {
  const results = await Promise.all(calls.map(({ tool, args }) => ALL[tool](args, ctx).catch((err) => { onError(tool, err); return [{ failed: tool }]; })));
  const failed = results.flat().filter((s) => s.failed).map((s) => s.failed);
  const seen = new Set();
  return { failed, sources: results.flat().filter((s) => !s.failed && !seen.has(s.key) && seen.add(s.key)).map((s, i) => ({ id: i + 1, ...s })) };
}
