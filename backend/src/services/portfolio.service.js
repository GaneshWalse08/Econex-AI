import { createHash } from 'node:crypto';
import { mlClient } from '../integrations/mlService.client.js';
import { InvestorProfile } from '../models/InvestorProfile.js';
import { Company, HistoricalPrice, Quote } from '../models/market.models.js';
import { ModelEvaluation } from '../models/ml.models.js';
import { PORTFOLIO_MAX, Portfolio } from '../models/Portfolio.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';
import { riskProfile } from './investor.service.js';
import { rankingInput } from './recommendation.service.js';

/**
 * Module 9: portfolios. The ML service builds and follows them (ml-service/src/portfolio); this service stores the ones a user
 * saves, adds company names, and checks every stock before it is stored. Nothing is ever bought or sold.
 */
const TTL = 10 * 60;
const ORDER = ['equal', 'min_risk', 'balanced_risk', 'max_sharpe', 'nifty50'];
const hash = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 24);

async function names(symbols) {
  const rows = await Company.find({ symbol: { $in: symbols } }, { _id: 0, symbol: 1, name: 1 }).lean();
  return Object.fromEntries(rows.map((c) => [c.symbol, c.name]));
}

/** Company names on every list of stocks in a result from the ML service. */
async function withNames(res) {
  const all = [...new Set([...(res.stocks ?? []), ...(res.picks ?? []).map((p) => p.symbol), ...(res.leftOut ?? []), ...(res.tooDear ?? []).map((d) => d.symbol)])];
  const n = await names(all);
  const methods = Object.fromEntries(Object.entries(res.methods).map(([m, r]) => [m, r.holdings ? { ...r, holdings: r.holdings.map((h) => ({ ...h, name: n[h.symbol] ?? null })) } : r]));
  return { ...res, methods, names: n, picks: res.picks?.map((p) => ({ ...p, name: n[p.symbol] ?? null })) };
}

export async function optimize(body) {
  const data = await getOrSet(`m9:opt:${hash(body)}`, TTL, async () => withNames(await mlClient.portfolioOptimize(body)));
  return { data, meta: { asOf: data.pricesAsOf, generatedAt: data.generatedAt } };
}

export async function suggest(userId, { kind, amount, sectors }) {
  let profile = null;
  if (kind === 'for_you') {
    const doc = await InvestorProfile.findOne({ userId }).lean();
    if (!doc) return { data: null, meta: { needsProfile: true } };
    profile = rankingInput(doc, riskProfile(doc));
  }
  const input = { kind, amount, sectors: kind === 'sector' ? sectors : [], profile };
  const data = await getOrSet(`m9:sug:${hash(input)}`, TTL, async () => withNames(await mlClient.portfolioSuggest(input)));
  return { data: { ...data, profileUsed: profile }, meta: { asOf: data.pricesAsOf, generatedAt: data.generatedAt } };
}

/** Every ready-made draft with its split of the money. The same for all users; prices change once a day. */
export async function drafts() {
  const data = await getOrSet('m9:drafts', 3 * TTL, async () => {
    const res = await mlClient.portfolioDrafts();
    const n = await names([...new Set(res.drafts.flatMap((d) => d.holdings.map((h) => h.symbol)))]);
    return { ...res, drafts: res.drafts.map((d) => ({ ...d, holdings: d.holdings.map((h) => ({ ...h, name: n[h.symbol] ?? null })) })) };
  });
  return { data, meta: { asOf: data.pricesAsOf, generatedAt: data.generatedAt } };
}

/** The latest trading day with a stored close: a saved portfolio is followed from there. */
async function latestDay() {
  const d = await HistoricalPrice.findOne({ 'meta.symbol': '^NSEI' }, { date: 1 }).sort({ date: -1 }).lean();
  if (!d) throw ApiError.unavailable('NO_PRICES', 'No prices stored yet');
  return d.date.toISOString().slice(0, 10);
}

async function quotes(symbols) {
  const rows = await Quote.find({ symbol: { $in: symbols }, kind: 'stock' }, { _id: 0, symbol: 1, last: 1, quoteTime: 1 }).lean();
  return Object.fromEntries(rows.map((q) => [q.symbol, q]));
}

/** Checks every stock and records the price the tracking starts from. */
async function priced(holdings) {
  const q = await quotes(holdings.map((h) => h.symbol));
  const unknown = holdings.filter((h) => !Number.isFinite(q[h.symbol]?.last)).map((h) => h.symbol);
  if (unknown.length) throw ApiError.badRequest(`No price for: ${unknown.join(', ')}`);
  return holdings.map((h) => ({ symbol: h.symbol, shares: h.shares, priceAtStart: q[h.symbol].last }));
}

/** Value now from the latest quotes, against the value when it was saved. Prices only: dividends are not in these two numbers. */
function summarise(p, q, n) {
  const rows = p.holdings.map((h) => {
    const price = q[h.symbol]?.last ?? null;
    return { symbol: h.symbol, name: n[h.symbol] ?? null, shares: h.shares, priceAtStart: h.priceAtStart, price,
      value: price == null ? null : price * h.shares, change: price == null || !h.priceAtStart ? null : price / h.priceAtStart - 1 };
  });
  const known = rows.every((r) => r.value != null);
  const now = known ? rows.reduce((s, r) => s + r.value, 0) + p.cash : null;
  const start = rows.reduce((s, r) => s + (r.priceAtStart ?? 0) * r.shares, 0) + p.cash;
  const { userId, ...rest } = p;
  return { ...rest, holdings: rows, valueAtStart: start, valueNow: now, change: now == null ? null : now / start - 1 };
}

export async function list(userId) {
  const docs = await Portfolio.find({ userId }).sort({ updatedAt: -1 }).lean();
  const symbols = [...new Set(docs.flatMap((p) => p.holdings.map((h) => h.symbol)))];
  const [q, n] = await Promise.all([quotes(symbols), names(symbols)]);
  return { data: { portfolios: docs.map((p) => summarise(p, q, n)), max: PORTFOLIO_MAX }, meta: {} };
}

async function own(userId, id) {
  const p = await Portfolio.findOne({ _id: id, userId }).lean();
  if (!p) throw ApiError.notFound('Portfolio not found');
  return p;
}

export async function detail(userId, id) {
  const p = await own(userId, id);
  const symbols = p.holdings.map((h) => h.symbol);
  const [q, n] = await Promise.all([quotes(symbols), names(symbols)]);
  let track = null;
  let trackError = null;
  try {
    track = await mlClient.portfolioTrack({ holdings: p.holdings.map(({ symbol, shares }) => ({ symbol, shares })), cash: p.cash, since: p.startedOn });
  } catch (err) {
    trackError = err.message; // the holdings still show; only the history is missing
  }
  return { data: { ...summarise(p, q, n), track }, meta: { trackError } };
}

export async function create(userId, body) {
  if ((await Portfolio.countDocuments({ userId })) >= PORTFOLIO_MAX) throw ApiError.badRequest(`You can save at most ${PORTFOLIO_MAX} portfolios`);
  const [holdings, startedOn] = await Promise.all([priced(body.holdings), latestDay()]);
  const doc = await Portfolio.create({ ...body, userId, holdings, startedOn });
  return detail(userId, doc._id);
}

export async function update(userId, id, body) {
  await own(userId, id);
  const set = { ...body };
  if (body.holdings) {  // a different portfolio: follow it from today, so the record never mixes the two
    [set.holdings, set.startedOn] = await Promise.all([priced(body.holdings), latestDay()]);
  }
  await Portfolio.updateOne({ _id: id, userId }, { $set: set }, { runValidators: true });
  return detail(userId, id);
}

export async function remove(userId, id) {
  const r = await Portfolio.deleteOne({ _id: id, userId });
  if (!r.deletedCount) throw ApiError.notFound('Portfolio not found');
  return list(userId);
}

/**
 * Improve a saved portfolio: the ML service compares today's mix with the goal's mix for the same shares (plus any swaps)
 * and lists the whole shares to sell and buy. The user's investor profile, if any, is used to rank the shares for the
 * weak-share check; without one, an average investor's ranking is used and the page says so. Nothing is saved or traded here.
 */
export async function improve(userId, id, body) {
  const p = await own(userId, id);
  const doc = await InvestorProfile.findOne({ userId }).lean();
  const profile = doc ? rankingInput(doc, riskProfile(doc)) : null;
  const held = new Set(p.holdings.map((h) => h.symbol));
  const input = { holdings: p.holdings.map(({ symbol, shares }) => ({ symbol, shares })), cash: p.cash, ...body,
    keep: body.keep.filter((k) => held.has(k) || body.add.includes(k)), drop: body.drop.filter((d) => held.has(d)), profile };
  const data = await getOrSet(`m9:imp:${hash(input)}`, TTL, async () => {
    const res = await mlClient.portfolioImprove(input);
    const n = await names(Object.keys(res.sectors ?? {}));
    const named = (rows) => rows?.map((r) => ({ ...r, name: n[r.symbol] ?? null }));
    return { ...res, names: n, trades: named(res.trades), before: { ...res.before, holdings: named(res.before.holdings) },
      after: { ...res.after, holdings: named(res.after.holdings) },
      weak: res.weak.map((w) => ({ ...w, name: n[w.symbol] ?? null, alternatives: named(w.alternatives) })) };
  });
  return { data: { ...data, portfolio: { id: String(p._id), name: p.name, startedOn: p.startedOn }, profileUsed: Boolean(profile) },
    meta: { asOf: data.pricesAsOf, generatedAt: data.generatedAt } };
}

/** How the methods did on past data (python -m src.portfolio.evaluate run). */
export async function evaluation() {
  return getOrSet('m9:evaluation', 3600, async () => {
    const rows = await ModelEvaluation.find({ module: 'M9' }, { _id: 0 }).lean();
    if (!rows.length) return { data: null, meta: { tested: false } };
    rows.sort((a, b) => ORDER.indexOf(a.model) - ORDER.indexOf(b.model));
    return { data: { methods: rows.map((r) => ({ model: r.model, label: r.modelLabel, isBaseline: r.isBaseline, results: r.results })), info: rows[0].data, notes: rows[0].notes ?? [] },
      meta: { tested: true, testedAt: rows[0].trainedAt, version: rows[0].version } };
  });
}
