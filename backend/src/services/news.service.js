import { EsgMetric } from '../models/esg.models.js';
import { mlClient } from '../integrations/mlService.client.js';
import { Company } from '../models/market.models.js';
import { ModelEvaluation, NewsArticle, NewsDaily, NewsFeedWindow, NewsItem, NewsRun, NewsSectorDaily, NewsUsage } from '../models/ml.models.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';

/**
 * Module 6 (news sentiment) and Module 7 (news impact). Headlines come from a news provider
 * (ml-service/src/news/providers), company links from our own matching, sentiment from ml-service/src/news/sentiment.py and the impact
 * test from ml-service/src/news/impact.py. Nothing here computes a number of its own beyond
 * counting and averaging stored values.
 */
const TTL = 10 * 60;
const PROVIDERS = {
  marketaux: { name: 'Marketaux', url: 'https://www.marketaux.com/' },
  finnhub: { name: 'Finnhub', url: 'https://finnhub.io/' },
  gdelt: { name: 'The GDELT Project', url: 'https://www.gdeltproject.org/' },
};
const LIVE_MS = 4 * 3600 * 1000; // two missed runs: no longer called live
const GDELT_LIVE_MS = 8 * 3600 * 1000; // collected every 3 hours there, and the free scheduler can start late
const ABOUT = { relation: 'about' };
const M6_ORDER = ['vader', 'logistic_regression', 'finbert_zero_shot', 'finbert'];
const ARTICLE_FIELDS = { _id: 0, symbol: 1, title: 1, url: 1, domain: 1, seenAt: 1, sentiment: 1, sentimentScore: 1,
  relation: 1, mode: 1, matchedName: 1, matchedIn: 1, rule: 1, source: 1, timestampKind: 1 };
const DAY = 24 * 3600 * 1000;

async function names(symbols) {
  const rows = await Company.find({ symbol: { $in: [...new Set(symbols)] } }, { _id: 0, symbol: 1, name: 1, sector: 1 }).lean();
  return Object.fromEntries(rows.map((c) => [c.symbol, c]));
}

const withName = (rows, nm) => rows.map((r) => ({ ...r, name: nm[r.symbol]?.name ?? null, sector: nm[r.symbol]?.sector ?? null }));

function tally(rows) {
  const out = { total: 0, positive: 0, neutral: 0, negative: 0, unscored: 0 };
  for (const r of rows) {
    out.total += r.n;
    out[['positive', 'neutral', 'negative'].includes(r._id) ? r._id : 'unscored'] += r.n;
  }
  return out;
}

async function coverage() {
  const [c] = await NewsArticle.aggregate([{ $match: ABOUT }, { $group: { _id: null, articles: { $sum: 1 }, from: { $min: '$seenAt' }, to: { $max: '$seenAt' },
    symbols: { $addToSet: '$symbol' } } }]);
  return c ? { articles: c.articles, companies: c.symbols.length, from: c.from, to: c.to } : { articles: 0, companies: 0, from: null, to: null };
}

/** Which providers the stored headlines came from: shown as the credit. */
async function sources() {
  return (await NewsItem.distinct('provider')).sort().map((s) => PROVIDERS[s] ?? { name: s, url: null });
}

/** The public website shows GDELT headlines only: the other providers do not allow public display. */
async function gdeltCollection() {
  const [last, good] = await Promise.all([{}, { status: 'completed' }].map((f) => NewsRun.findOne({ kind: 'gdelt', ...f }, { _id: 0, startedAt: 1, status: 1 }).sort({ startedAt: -1 }).lean()));
  return last && { ...last, caughtUp: true, provider: PROVIDERS.gdelt.name, lastSuccessAt: good?.startedAt ?? null, live: Boolean(good) && Date.now() - good.startedAt < GDELT_LIVE_MS };
}

/** The last collection run. "live" only while runs keep succeeding; an incomplete run is reported as such. */
async function collection() {
  if (!(await NewsRun.exists({ kind: 'live' }))) return gdeltCollection();
  const [last, good] = await Promise.all([
    NewsRun.findOne({ kind: 'live' }, { _id: 0, provider: 1, startedAt: 1, status: 1, caughtUp: 1, requestsLeft: 1 }).sort({ startedAt: -1 }).lean(),
    NewsRun.findOne({ kind: 'live', $or: [{ status: 'completed' }, { 'stored.live.received': { $gt: 0 } }] }, { _id: 0, startedAt: 1 }).sort({ startedAt: -1 }).lean(),
  ]);
  if (!last) return null;
  return { ...last, provider: PROVIDERS[last.provider]?.name ?? last.provider, lastSuccessAt: good?.startedAt ?? null,
    live: Boolean(good) && Date.now() - good.startedAt < LIVE_MS };
}

/**
 * Collection statistics: news per ESG company (last 30 days), how much of the provider's feed was received
 * (last 7 days) and today's requests. A UTC day without a usage document means no request was sent yet.
 */
async function collectionStats(provider = 'marketaux') {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const [symbols, links, articles, windows, today, lastUsage] = await Promise.all([
    EsgMetric.distinct('symbol'),
    NewsArticle.aggregate([{ $match: { seenAt: { $gte: new Date(now - 30 * DAY) } } },
      { $group: { _id: '$symbol', about: { $sum: { $cond: [{ $eq: ['$relation', 'about'] }, 1, 0] } } } }]),
    NewsItem.countDocuments({}),
    NewsFeedWindow.find({ provider, to: { $gte: new Date(now - 7 * DAY) } }, { _id: 0, from: 1, found: 1, received: 1, status: 1 }).lean(),
    NewsUsage.findOne({ _id: `${provider}:${day}` }).lean(),
    NewsUsage.findOne({ provider }).sort({ day: -1 }).lean(),
  ]);
  const about = new Map(links.map((l) => [l._id, l.about]));
  const asked = windows.filter((w) => typeof w.found === 'number');
  const listed = asked.reduce((n, w) => n + w.found, 0);
  const received = asked.reduce((n, w) => n + Math.min(w.received, w.found), 0);
  const limit = today?.limit ?? lastUsage?.limit ?? null;
  const remaining = limit == null ? null : Math.max(0, Math.min(limit - (today?.used ?? 0), today?.providerRemaining ?? limit));
  return {
    companies: {
      days: 30, total: symbols.length,
      about: symbols.filter((s) => about.get(s) > 0).length,
      onlyMentioned: symbols.filter((s) => about.get(s) === 0).length,
      none: symbols.filter((s) => !about.has(s)).sort(),
    },
    articles,
    feed: { days: 7, listed, received, share: listed ? received / listed : null,
      since: windows.length ? new Date(Math.min(...windows.map((w) => w.from))) : null,
      waiting: asked.filter((w) => w.status === 'open').reduce((n, w) => n + Math.max(0, w.found - w.received), 0),
      periodsNotAsked: windows.length - asked.length },
    // "used" is what the allowance lost, so requests made with the same key outside ECONEX count too
    requests: limit == null ? null : { limit, used: limit - remaining, remaining, feed: today?.by?.feed ?? 0, search: today?.by?.search ?? 0,
      other: today?.by?.history ?? 0, retries: today?.retries ?? 0, resetsAt: new Date(Date.parse(`${day}T00:00:00Z`) + DAY) },
  };
}

/** Latest headlines + sentiment mix over the last 7 and 30 days. Counts use verified company news only. */
export async function getOverview({ symbol, sentiment, relation = 'about' } = {}) {
  return getOrSet(`m6:overview:${symbol ?? ''}:${sentiment ?? ''}:${relation}`, TTL, async () => {
    const [cov, src, run, mentioned, stats] = await Promise.all([coverage(), sources(), collection(), NewsArticle.countDocuments({ relation: 'mentioned' }), collectionStats()]);
    cov.mentioned = mentioned;
    if (!cov.articles && !mentioned) return { data: { coverage: cov, sources: src, collection: run, stats, latest: [], last7: null, companies30: [] }, meta: { collected: false } };
    const filter = { relation, ...(symbol ? { symbol } : {}), ...(sentiment ? { sentiment } : {}) };
    const to = new Date(); // "last 7 days" means from today, so old news can never look recent
    const since7 = new Date(to.getTime() - 7 * DAY);
    const since30 = new Date(to.getTime() - 30 * DAY);
    const [latest, mix7, by30] = await Promise.all([
      NewsArticle.find(filter, ARTICLE_FIELDS).sort({ seenAt: -1 }).limit(40).lean(),
      NewsArticle.aggregate([{ $match: { ...ABOUT, seenAt: { $gt: since7 } } }, { $group: { _id: '$sentiment', n: { $sum: 1 } } }]),
      NewsArticle.aggregate([
        { $match: { ...ABOUT, seenAt: { $gt: since30 } } },
        { $group: { _id: '$symbol', articles: { $sum: 1 }, meanScore: { $avg: '$sentimentScore' },
          positive: { $sum: { $cond: [{ $eq: ['$sentiment', 'positive'] }, 1, 0] } },
          negative: { $sum: { $cond: [{ $eq: ['$sentiment', 'negative'] }, 1, 0] } } } },
        { $sort: { articles: -1, _id: 1 } }, { $limit: 20 },
      ]),
    ]);
    const nm = await names([...latest.map((a) => a.symbol), ...by30.map((r) => r._id)]);
    const companies30 = withName(by30.map(({ _id, ...r }) => ({ symbol: _id, ...r })), nm);
    return {
      data: { coverage: cov, sources: src, collection: run, stats, latest: withName(latest, nm), last7: { since: since7, ...tally(mix7) }, companies30 },
      meta: { collected: true, newest: cov.to },
    };
  });
}

/** Every collected article, linked to a company or not, newest first, with its sectors and the companies it names. */
const PAGE = 30;
export async function getFeed({ sector, sentiment, region, day, q, page = 1 }) {
  return getOrSet(`m6:feed:${JSON.stringify([sector, sentiment, region, day, q, page])}`, TTL, async () => {
    const filter = {};
    if (sector) filter.sectors = { $elemMatch: { sector, ...(sentiment ? { sentiment } : {}) } }; // the mood for THAT sector
    else if (sentiment) filter.sentiment = sentiment;
    if (region) filter.region = region;
    if (day) { const from = new Date(`${day}T00:00:00+05:30`); filter.publishedAt = { $gte: from, $lt: new Date(from.getTime() + DAY) }; }
    if (q) { const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); filter.$or = [{ title: rx }, { description: rx }]; }
    const istToday = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const [rows, total, stored, today, sectors, src, indian, world, gdelt] = await Promise.all([
      NewsItem.find(filter, { title: 1, description: 1, snippet: 1, url: 1, domain: 1, publishedAt: 1, timestampKind: 1, provider: 1, category: 1, region: 1, sentiment: 1,
        sentimentScore: 1, sectors: 1 }).sort({ publishedAt: -1, _id: 1 }).skip((page - 1) * PAGE).limit(PAGE).lean(),
      NewsItem.countDocuments(filter),
      NewsItem.countDocuments({}),
      NewsItem.countDocuments({ publishedAt: { $gte: new Date(`${istToday}T00:00:00+05:30`) } }),
      NewsItem.distinct('sectors.sector'),
      sources(),
      NewsRun.findOne({ kind: 'live', status: 'completed' }, { _id: 0, startedAt: 1 }).sort({ startedAt: -1 }).lean(),
      NewsRun.findOne({ kind: 'world' }, { _id: 0, startedAt: 1, status: 1 }).sort({ startedAt: -1 }).lean(),
      NewsRun.findOne({ kind: 'gdelt', status: 'completed' }, { _id: 0, startedAt: 1 }).sort({ startedAt: -1 }).lean(),
    ]);
    const links = await NewsArticle.find({ articleId: { $in: rows.map((r) => r._id) } }, { _id: 0, articleId: 1, symbol: 1, relation: 1 }).lean();
    const items = rows.map(({ _id, description, snippet, ...r }) => ({ id: _id, ...r, summary: description || snippet || null, sectors: r.sectors ?? [],
      companies: links.filter((l) => l.articleId === _id).map(({ symbol, relation }) => ({ symbol, relation })) }));
    return { data: { items, total, page, pages: Math.ceil(total / PAGE), stored, today, sectors: sectors.sort(), sources: src,
      lastRuns: { india: indian?.startedAt ?? null, world: world ?? null, gdelt: gdelt?.startedAt ?? null } }, meta: {} };
  });
}

const MIN_NEWS = 3; // fewer headlines: no mood is claimed
const CLEAR = 0.2; // same cut-off as the mood words on the page
const MOVE = 0.25; // percent; smaller sector moves count as flat
const MIN_RECORD = 30;
const moodOf = (count, mean) => (count < MIN_NEWS ? 'too_few' : mean >= CLEAR ? 'good' : mean <= -CLEAR ? 'bad' : 'mixed');
const compound = (rows, key) => {
  const v = rows.map((r) => r[key]);
  return v.length && v.every((x) => typeof x === 'number') ? 100 * (v.reduce((p, x) => p * (1 + x / 100), 1) - 1) : null;
};

/** How often a clear sector mood and the sector's move (vs NIFTY 50) pointed the same way. Flat days are left out. */
function trackRecord(rows, key) {
  const d = rows.filter((r) => r.sector !== 'Whole market' && r.newsCount >= MIN_NEWS && Math.abs(r.scoreSum / r.newsCount) >= CLEAR
    && typeof r[key] === 'number' && Math.abs(r[key]) >= MOVE);
  return { cases: d.length, needed: MIN_RECORD, same: d.length >= MIN_RECORD ? d.filter((r) => Math.sign(r.scoreSum) === Math.sign(r[key])).length : null };
}

/** Module 7, sector view: news mood per sector over the last trading days, next to the sector's real share-price move. */
export async function getSectorImpact({ days = 5 }) {
  return getOrSet(`m6:sectors:${days}`, TTL, async () => {
    const all = await NewsSectorDaily.find({}, { _id: 0 }).sort({ date: 1 }).lean();
    if (!all.length) return { data: null, meta: { collected: false } };
    const dates = [...new Set(all.map((r) => r.date))].slice(-days);
    const names = [...new Set(all.map((r) => r.sector))];
    const headlines = await Promise.all(names.map((sector) => NewsItem.find({ 'sectors.sector': sector, publishedAt: { $gte: new Date(Date.parse(`${dates[0]}T00:00:00+05:30`) - 4 * DAY) } },
      { _id: 1, title: 1, url: 1, domain: 1, publishedAt: 1, region: 1, sectors: { $elemMatch: { sector } } }).sort({ publishedAt: -1 }).limit(5).lean()));
    const sectors = names.map((sector, i) => {
      const rows = all.filter((r) => r.sector === sector && dates.includes(r.date));
      const closed = rows.filter((r) => r.closed);
      const sum = (k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
      const count = sum('newsCount');
      const mean = count ? sum('scoreSum') / count : null;
      const movePct = compound(closed, 'movePct');
      const marketPct = compound(closed, 'marketPct');
      const relativePct = sector === 'Whole market' || movePct == null || marketPct == null ? null : movePct - marketPct;
      const mood = moodOf(count, mean);
      const move = sector === 'Whole market' ? movePct : relativePct;
      // Agreement uses only the news of days that have closed: today's headlines cannot be compared with last week's prices.
      const closedCount = closed.reduce((n, r) => n + r.newsCount, 0);
      const closedMood = moodOf(closedCount, closedCount ? closed.reduce((n, r) => n + r.scoreSum, 0) / closedCount : null);
      let match = null;
      if (closedMood !== mood) match = count > closedCount && (mood === 'good' || mood === 'bad') ? 'waiting' : null;
      else if (mood === 'good' || mood === 'bad') {
        if (move == null) match = 'waiting';
        else if (Math.abs(move) < MOVE) match = 'flat';
        else match = (move > 0) === (closedMood === 'good') ? 'same' : 'opposite';
      }
      return { sector, newsCount: count, indiaCount: sum('indiaCount'), positive: sum('positive'), neutral: sum('neutral'), negative: sum('negative'), meanScore: mean, mood,
        movePct, marketPct, relativePct, match, stocks: closed.at(-1)?.stocks ?? null,
        daily: rows.map((r) => ({ date: r.date, closed: r.closed, newsCount: r.newsCount, meanScore: r.newsCount ? r.scoreSum / r.newsCount : null, movePct: r.movePct, relativePct: r.relativePct })),
        headlines: headlines[i].map(({ _id, sectors: s, ...h }) => ({ id: _id, ...h, sentiment: s?.[0]?.sentiment ?? null })) };
    }).sort((a, b) => b.newsCount - a.newsCount || a.sector.localeCompare(b.sector));
    const closedDates = [...new Set(all.filter((r) => r.closed && dates.includes(r.date)).map((r) => r.date))];
    return { data: { days, from: dates[0], to: dates.at(-1), closedDays: closedDates.length, lastClose: closedDates.at(-1) ?? null, openDays: dates.length - closedDates.length, sectors,
      record: { sameDay: trackRecord(all, 'relativePct'), nextDay: trackRecord(all, 'nextRelativePct') }, sources: await sources() }, meta: { collected: true } };
  });
}

/** One company: its headlines and its daily headline count / mean sentiment (last 180 trading days stored). */
export async function getCompany(symbol) {
  return getOrSet(`m6:company:${symbol}`, TTL, async () => {
    const [company, articles, mentions, daily, mix, src] = await Promise.all([
      Company.findOne({ symbol }, { _id: 0, symbol: 1, name: 1, sector: 1 }).lean(),
      NewsArticle.find({ symbol, ...ABOUT }, ARTICLE_FIELDS).sort({ seenAt: -1 }).limit(60).lean(),
      NewsArticle.find({ symbol, relation: 'mentioned' }, ARTICLE_FIELDS).sort({ seenAt: -1 }).limit(20).lean(),
      NewsDaily.find({ symbol }, { _id: 0, date: 1, newsCount: 1, newsMean: 1 }).sort({ date: -1 }).limit(180).lean(),
      NewsArticle.aggregate([{ $match: { symbol, ...ABOUT } }, { $group: { _id: '$sentiment', n: { $sum: 1 } } }]),
      sources(),
    ]);
    if (!company) throw ApiError.notFound(`Unknown company ${symbol}`);
    return { data: { ...company, sources: src, articles, mentions, daily: daily.reverse(), mix: tally(mix) }, meta: { count: articles.length } };
  });
}

/** Module 6 model comparison (VADER vs logistic regression vs FinBERT). */
export async function getModels() {
  return getOrSet('m6:models', 24 * 3600, async () => {
    const rows = await ModelEvaluation.find({ module: 'M6' }, { _id: 0 }).lean();
    if (!rows.length) return { data: null, meta: { trained: false } };
    const h = rows[0];
    const models = rows.map((e) => ({ model: e.model, label: e.modelLabel, selected: e.selected, results: e.results, params: e.params }))
      .sort((a, b) => M6_ORDER.indexOf(a.model) - M6_ORDER.indexOf(b.model));
    return { data: { models, significance: h.significance, dataInfo: h.data, notes: h.notes ?? [] },
      meta: { trained: true, trainedAt: h.trainedAt, version: h.version } };
  });
}

/** Module 7 past test: price-only vs price + news per target and model family, the event study and the sector record. */
export async function getImpact() {
  return getOrSet('m6:impact', TTL, async () => {
    const rows = await ModelEvaluation.find({ module: 'M7' }, { _id: 0 }).lean();
    if (!rows.length) return { data: null, meta: { trained: false, news: await coverage() } };
    const targets = {};
    for (const r of rows) {
      const t = (targets[r.target] ??= { target: r.target, label: r.taskLabel, families: {} });
      const f = (t.families[r.family] ??= { family: r.family });
      f[r.featureSet] = r.results;
      if (r.featureSet === 'price_news') Object.assign(f, { comparison: r.comparison, verdict: r.verdict });
    }
    const order = ['abnormal_return', 'direction', 'move_size'];
    const list = Object.values(targets).sort((a, b) => order.indexOf(a.target) - order.indexOf(b.target))
      .map((t) => ({ ...t, families: ['linear', 'random_forest'].map((f) => t.families[f]).filter(Boolean) }));
    const h = rows[0];
    return { data: { targets: list, window: h.window, eventStudy: h.eventStudy, sectorRecord: h.sectorRecord ?? null, dataCheck: h.dataCheck ?? null, testPeriod: h.testPeriod ?? null, source: PROVIDERS[h.source] ?? null }, meta: { trained: true, trainedAt: h.trainedAt, version: h.version } };
  });
}

/** Live sentiment of one headline typed by the user. Not cached. */
export async function sentiment({ text, company }) {
  return { data: await mlClient.newsSentiment(text, company), meta: {} };
}
