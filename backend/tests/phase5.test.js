import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// Test fixtures only (synthetic values), shaped like the documents ml-service/src/news writes.
let app;
let mlHttp;
let cookie;
let clearMemoryCache;
const trainedAt = new Date('2026-12-14T10:00:00Z');
const daysAgo = (n) => new Date(Date.now() - n * 864e5);

beforeAll(async () => {
  app = await startTestEnv();
  ({ mlHttp } = await import('../src/integrations/mlService.client.js'));
  ({ clearMemoryCache } = await import('../src/utils/cache.js'));
  const db = mongoose.connection.db;
  await db.collection('companies').insertMany([
    { symbol: 'INFY', name: 'Infosys', sector: 'Information Technology', inUniverse: true },
    { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'Information Technology', inUniverse: true },
  ]);
  const link = (symbol, title, n, seenAt, sentiment, sentimentScore, extra = {}) => ({ symbol, title, url: `https://a.example/${n}`, articleId: `${n}`,
    domain: 'a.example', seenAt, relation: 'about', mode: 'live', source: 'marketaux', matchedName: symbol, rule: 'named_in_headline', sentiment, sentimentScore, ...extra });
  await db.collection('newsarticles').insertMany([
    link('INFY', 'Infosys profit rises', 1, daysAgo(1), 'positive', 0.8),
    link('INFY', 'Infosys faces lawsuit', 2, daysAgo(4), 'negative', -0.7),
    link('TCS', 'TCS board meets', 3, daysAgo(2), 'neutral', 0.0),
    link('TCS', 'TCS wins deal', 4, daysAgo(75), 'positive', 0.9, { mode: 'backfill' }),
    { ...link('TCS', 'Stocks to watch: TCS, Infosys', 5, daysAgo(0.5)), relation: 'mentioned', rule: 'round_up_headline' },
  ]);
  await db.collection('newsruns').insertMany([
    { kind: 'live', provider: 'marketaux', startedAt: new Date(Date.now() - 2 * 3600e3), status: 'completed', caughtUp: true },
    { kind: 'live', provider: 'marketaux', startedAt: new Date(Date.now() - 600e3), status: 'quota_exhausted', caughtUp: false, stored: { live: { received: 0 } } },
  ]);
  await db.collection('esgmetrics').insertMany(['INFY', 'TCS', 'WIPRO', 'ITC'].map((symbol) => ({ symbol, fiscalYear: 2026 })));
  await db.collection('newsarticles').insertOne({ ...link('ITC', 'Stocks to watch: ITC', 6, daysAgo(40)), relation: 'mentioned' });
  await db.collection('newsitems').insertMany([1, 2, 3, 4, 5, 6].map((n) => ({ _id: `${n}`, publishedAt: daysAgo(n), provider: 'marketaux' })));
  await db.collection('newsfeedwindows').insertMany([
    { _id: 'a', provider: 'marketaux', from: daysAgo(2), to: daysAgo(1), found: 20, received: 20, status: 'done' },
    { _id: 'b', provider: 'marketaux', from: daysAgo(1), to: daysAgo(0.5), found: 20, received: 10, status: 'open' },
    { _id: 'c', provider: 'marketaux', from: daysAgo(0.5), to: daysAgo(0.1), found: null, received: 0, status: 'open' },
    { _id: 'd', provider: 'marketaux', from: daysAgo(21), to: daysAgo(20), found: 100, received: 0, status: 'given_up' },
  ]);
  await db.collection('newsdaily').insertMany([
    { symbol: 'INFY', date: '2026-12-10', newsCount: 1, newsMean: -0.7 },
    { symbol: 'INFY', date: '2026-12-11', newsCount: 1, newsMean: 0.8 },
  ]);
  await db.collection('modelevaluations').insertMany([
    { module: 'M6', task: 'news_sentiment', target: 'sentiment', model: 'finbert', modelLabel: 'FinBERT', selected: true,
      results: { test: { macroF1: 0.85 } }, significance: { finbert_vs_vader: 0.001 }, data: { sentfin: {} }, notes: ['n'], trainedAt, version: 'm6-v1.0' },
    { module: 'M6', task: 'news_sentiment', target: 'sentiment', model: 'vader', modelLabel: 'VADER', selected: false,
      results: { test: { macroF1: 0.5 } }, significance: { finbert_vs_vader: 0.001 }, trainedAt, version: 'm6-v1.0' },
    ...['price', 'price_news'].map((fs) => ({
      module: 'M7', task: 'news_impact', target: 'abnormal_return', taskLabel: 'Next-day return vs NIFTY 50', model: `linear_${fs}`,
      family: 'linear', featureSet: fs, results: { all: { rmse: 0.02 } }, comparison: fs === 'price_news' ? { all: { p: 0.4 } } : null,
      verdict: fs === 'price_news' ? { all: 'no_clear_difference' } : null, window: { months: 12 }, eventStudy: { no_news: {} }, source: 'gdelt', sectorRecord: { sameDay: { cases: 40 } }, trainedAt, version: 'm7-v1.0',
    })),
  ]);
  const reg = await request(app).post('/api/auth/register').send({ name: 'Phase Five', email: 'p5@example.com', password: 'secret123' });
  cookie = reg.headers['set-cookie'].find((c) => c.startsWith('econex_token='));
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => { jest.restoreAllMocks(); clearMemoryCache(); });

describe('Module 6: news', () => {
  test('requires authentication', async () => {
    expect((await request(app).get('/api/news')).status).toBe(401);
  });

  test('overview: verified news only, newest first, provider credited, incomplete collection reported', async () => {
    const res = await request(app).get('/api/news').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.sources).toEqual([{ name: 'Marketaux', url: 'https://www.marketaux.com/' }]);
    expect(d.collection).toMatchObject({ provider: 'Marketaux', status: 'quota_exhausted', live: true });
    expect(d.coverage).toMatchObject({ articles: 4, companies: 2, mentioned: 2 });
    expect(d.latest.map((a) => a.url)).toEqual([1, 3, 2, 4].map((n) => `https://a.example/${n}`));
    expect(d.latest[0].name).toBe('Infosys');
    // the 75-day-old headline and the list that only mentions TCS do not count
    expect(d.last7).toMatchObject({ total: 3, positive: 1, neutral: 1, negative: 1 });
    expect(d.companies30.find((c) => c.symbol === 'INFY')).toMatchObject({ articles: 2, positive: 1, negative: 1 });
  });

  test('statistics: companies, articles, feed coverage and requests, with a new UTC day starting at zero', async () => {
    const usage = mongoose.connection.db.collection('newsusage');
    const get = async () => { clearMemoryCache(); return (await request(app).get('/api/news').set('Cookie', cookie)).body.data.stats; };
    expect((await get()).requests).toBeNull(); // nothing known: not shown as 0 of 25
    await usage.insertOne({ _id: 'marketaux:2026-01-01', provider: 'marketaux', day: '2026-01-01', limit: 25, used: 24 });
    const s = await get();
    expect(s.companies).toEqual({ days: 30, total: 4, about: 2, onlyMentioned: 0, none: ['ITC', 'WIPRO'] }); // ITC's mention is 40 days old
    expect(s.articles).toBe(6);
    expect(s.feed).toMatchObject({ listed: 40, received: 30, share: 0.75, waiting: 10, periodsNotAsked: 1 });
    expect(s.requests).toMatchObject({ limit: 25, used: 0, remaining: 25 });
    const day = new Date().toISOString().slice(0, 10);
    await usage.insertOne({ _id: `marketaux:${day}`, provider: 'marketaux', day, limit: 25, used: 9, providerRemaining: 14, retries: 2, by: { feed: 8, search: 1 } });
    expect((await get()).requests).toMatchObject({ used: 11, remaining: 14, feed: 8, search: 1, retries: 2 });
  });

  test('a run that delivered articles before the allowance ran out still counts as the last delivery', async () => {
    const runs = mongoose.connection.db.collection('newsruns');
    const startedAt = new Date(Date.now() - 300e3);
    const { insertedId } = await runs.insertOne({ kind: 'live', provider: 'marketaux', startedAt, status: 'quota_exhausted', caughtUp: false, stored: { live: { received: 3 } } });
    const res = await request(app).get('/api/news').set('Cookie', cookie);
    await runs.deleteOne({ _id: insertedId });
    expect(res.body.data.collection).toMatchObject({ status: 'quota_exhausted', lastSuccessAt: startedAt.toISOString(), live: true });
  });

  test('overview filters by company and sentiment and rejects bad filters', async () => {
    const res = await request(app).get('/api/news?symbol=infy&sentiment=negative').set('Cookie', cookie);
    expect(res.body.data.latest.map((a) => a.title)).toEqual(['Infosys faces lawsuit']);
    const m = await request(app).get('/api/news?relation=mentioned&symbol=TCS').set('Cookie', cookie);
    expect(m.body.data.latest).toEqual([expect.objectContaining({ title: 'Stocks to watch: TCS, Infosys', relation: 'mentioned', rule: 'round_up_headline' })]);
    expect((await request(app).get('/api/news?relation=all').set('Cookie', cookie)).status).toBe(400);
    expect((await request(app).get('/api/news?sentiment=angry').set('Cookie', cookie)).status).toBe(400);
  });

  test('company: headlines, daily trend in date order, unknown company 404', async () => {
    const res = await request(app).get('/api/news/company/INFY').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.daily.map((r) => r.date)).toEqual(['2026-12-10', '2026-12-11']);
    expect(res.body.data.mix).toMatchObject({ total: 2, positive: 1, negative: 1 });
    const tcs = (await request(app).get('/api/news/company/TCS').set('Cookie', cookie)).body.data;
    expect([tcs.articles.length, tcs.mentions.length, tcs.mix.total]).toEqual([2, 1, 2]); // a mention never enters the mood
    expect((await request(app).get('/api/news/company/NOPE').set('Cookie', cookie)).status).toBe(404);
  });

  test('models: M6 comparison in fixed order with the selected model flagged', async () => {
    const res = await request(app).get('/api/news/models').set('Cookie', cookie);
    expect(res.body.data.models.map((m) => m.model)).toEqual(['vader', 'finbert']);
    expect(res.body.data.models.find((m) => m.selected).model).toBe('finbert');
    expect(res.body.meta.trained).toBe(true);
  });

  test('sentiment: validates input and forwards to the ML service', async () => {
    expect((await request(app).post('/api/news/sentiment').set('Cookie', cookie).send({ text: 'hi' })).status).toBe(400);
    const spy = jest.spyOn(mlHttp, 'request').mockResolvedValueOnce({ data: { model: 'finbert', result: { label: 'positive' } } });
    const res = await request(app).post('/api/news/sentiment').set('Cookie', cookie).send({ text: 'Infosys profit rises', company: 'Infosys' });
    expect(res.status).toBe(200);
    expect(res.body.data.result.label).toBe('positive');
    expect(spy.mock.calls[0][0]).toMatchObject({ method: 'post', url: '/ml/news/sentiment', data: { text: 'Infosys profit rises', company: 'Infosys' } });
  });

  test('sentiment: ML service down gives 503', async () => {
    jest.spyOn(mlHttp, 'request').mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const res = await request(app).post('/api/news/sentiment').set('Cookie', cookie).send({ text: 'Infosys profit rises' });
    expect(res.status).toBe(503);
  });
});

describe('Module 7: news impact', () => {
  test('groups price-only and price + news per target and family, with the verdict', async () => {
    const res = await request(app).get('/api/news/impact').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const t = res.body.data.targets[0];
    expect(t.target).toBe('abnormal_return');
    expect(t.families[0]).toMatchObject({ family: 'linear', price: { all: { rmse: 0.02 } }, verdict: { all: 'no_clear_difference' } });
    expect(res.body.data.window.months).toBe(12);
    expect(res.body.data.sectorRecord.sameDay.cases).toBe(40);
    expect(res.body.data.source).toEqual({ name: 'The GDELT Project', url: 'https://www.gdeltproject.org/' });
  });
});

describe('Live news job', () => {
  test('news catch-up: respects hours, skips when fresh, runs once when stale', async () => {
    const { checkNewsFreshness } = await import('../src/jobs/marketJobs.js');
    const runs = mongoose.connection.db.collection('newsruns');
    const spy = jest.spyOn(mlHttp, 'request').mockResolvedValue({ data: { status: 'completed', result: { status: 'completed' } } });
    const noon = new Date('2026-12-15T06:30:00Z');
    await runs.deleteMany({});
    await runs.insertOne({ kind: 'live', startedAt: new Date(noon - 3600e3) });
    expect((await checkNewsFreshness(new Date('2026-12-15T20:00:00Z'))).action).toBe('outside_hours');
    expect((await checkNewsFreshness(noon)).action).toBe('fresh');
    await runs.updateOne({}, { $set: { startedAt: new Date(noon - 5 * 3600e3) } });
    expect((await checkNewsFreshness(noon)).action).toBe('ran');
    expect((await checkNewsFreshness(new Date(noon.getTime() + 600e3))).action).toBe('waiting');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({ method: 'post', url: '/ml/ingest/market/news' });
  });

  test('scheduled runs stay inside the free plan: at most 24 requests a day', async () => {
    const { SCHEDULES } = await import('../src/jobs/marketJobs.js');
    expect(SCHEDULES.find((s) => s.job === 'news').pattern).toBe('10 7-21/2 * * *'); // 8 runs x 3 requests
  });
});
