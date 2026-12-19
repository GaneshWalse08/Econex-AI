import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// Synthetic values, shaped like the documents ml-service/src/news writes.
let app; let mlHttp; let cookie; let clearMemoryCache; let db;
const at = (s) => new Date(s);
const get = (url) => request(app).get(url).set('Cookie', cookie);

beforeAll(async () => {
  app = await startTestEnv();
  ({ mlHttp } = await import('../src/integrations/mlService.client.js'));
  ({ clearMemoryCache } = await import('../src/utils/cache.js'));
  db = mongoose.connection.db;
  const sec = (sector, sentiment) => ({ sector, matchedName: sector, sentiment, sentimentScore: 0.9 });
  await db.collection('newsitems').insertMany([
    { _id: 'a', title: 'Banks rally (again)', description: 'Lenders gained.', url: 'https://x.example/a', publishedAt: at('2026-12-15T05:00:00Z'), provider: 'marketaux', region: 'India', sentiment: 'positive', sectors: [sec('Banking', 'positive'), sec('Power', 'negative')] },
    { _id: 'b', title: 'Oil slides', snippet: 'Crude fell.', url: 'https://x.example/b', publishedAt: at('2026-12-15T20:00:00Z'), provider: 'finnhub', category: 'general', region: 'World', sentiment: 'negative', sectors: [sec('Oil, Gas & Consumable Fuels', 'negative')] },
    { _id: 'c', title: 'Village fair opens', url: 'https://x.example/c', publishedAt: at('2026-12-14T05:00:00Z'), provider: 'finnhub', region: 'World', sentiment: 'neutral', sectors: [] },
  ]);
  await db.collection('newsarticles').insertOne({ articleId: 'a', symbol: 'HDFCBANK', relation: 'mentioned' });
  const row = (sector, date, newsCount, mean, movePct, relativePct, extra = {}) => ({ sector, date, closed: movePct != null, newsCount, indiaCount: 1, positive: 0, neutral: 0, negative: 0,
    scoreSum: newsCount * mean, movePct, relativePct, marketPct: movePct == null ? null : 1, nextRelativePct: null, stocks: 12, ...extra });
  await db.collection('newssectordaily').insertMany([
    row('Banking', '2026-12-14', 2, 0.9, 2, 1), row('Banking', '2026-12-15', 2, 0.5, 2, 1), row('Banking', '2026-12-16', 1, 0.9, null, null),
    row('Power', '2026-12-14', 4, 0.9, -1, -2), row('Power', '2026-12-15', 0, 0, 1, 0), row('Power', '2026-12-16', 0, 0, null, null),
    row('Telecom', '2026-12-14', 1, 0.9, 2, 1), row('Telecom', '2026-12-15', 0, 0, 2, 1), row('Telecom', '2026-12-16', 3, 0.9, null, null),
    row('Realty', '2026-12-14', 1, -0.9, 1, 0), row('Realty', '2026-12-15', 0, 0, 1, 0), row('Realty', '2026-12-16', 0, 0, null, null),
  ]);
  const reg = await request(app).post('/api/auth/register').send({ name: 'Sector', email: 'sec@example.com', password: 'secret123' });
  cookie = reg.headers['set-cookie'].find((c) => c.startsWith('econex_token='));
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => { jest.restoreAllMocks(); clearMemoryCache(); });

describe('All news', () => {
  test('lists every article, linked to a company or not, newest first, with summary, sectors and companies', async () => {
    expect((await request(app).get('/api/news/feed')).status).toBe(401);
    const d = (await get('/api/news/feed')).body.data;
    expect(d.items.map((i) => i.id)).toEqual(['b', 'a', 'c']);
    expect(d).toMatchObject({ total: 3, pages: 1, stored: 3, lastRuns: { india: null, world: null, gdelt: null } });
    expect(d.sources.map((s) => s.name)).toEqual(['Finnhub', 'Marketaux']);
    expect(d.items[0].summary).toBe('Crude fell.');
    expect(d.items[1].companies).toEqual([{ symbol: 'HDFCBANK', relation: 'mentioned' }]);
    expect(d.items[2].sectors).toEqual([]);
  });

  test('filters: the mood belongs to the chosen sector; region, IST day and text search', async () => {
    const ids = async (q) => (await get(`/api/news/feed?${q}`)).body.data.items.map((i) => i.id);
    expect(await ids('sector=Power&sentiment=positive')).toEqual([]); // article a is good for banks, bad for power
    expect(await ids('sector=Power&sentiment=negative')).toEqual(['a']);
    expect(await ids('region=World')).toEqual(['b', 'c']);
    expect(await ids('day=2026-12-16')).toEqual(['b']); // 20:00 UTC is already the next day in India
    expect(await ids('q=(again)')).toEqual(['a']);
    expect(await ids('page=2')).toEqual([]);
    for (const bad of ['region=Mars', 'day=15-12-2026', 'page=0']) expect((await get(`/api/news/feed?${bad}`)).status).toBe(400);
  });
});

describe('Sector impact', () => {
  test('mood, real move and whether they agree, without claiming anything from one headline', async () => {
    const d = (await get('/api/news/sectors?days=5')).body.data;
    const by = Object.fromEntries(d.sectors.map((s) => [s.sector, s]));
    expect(d).toMatchObject({ from: '2026-12-14', to: '2026-12-16', closedDays: 2, openDays: 1, lastClose: '2026-12-15' });
    expect(by.Banking).toMatchObject({ newsCount: 5, mood: 'good', match: 'same' });
    expect(by.Banking.movePct).toBeCloseTo(4.04); // 2% and then 2% again
    expect(by.Banking.relativePct).toBeCloseTo(2.03);
    expect(by.Power).toMatchObject({ mood: 'good', match: 'opposite' });
    expect(by.Telecom).toMatchObject({ newsCount: 4, mood: 'good', match: 'waiting' }); // most of its news is from a day that has not closed
    expect(by.Realty).toMatchObject({ mood: 'too_few', match: null });
    expect(by.Banking.headlines[0]).toMatchObject({ id: 'a', sentiment: 'positive' });
    expect(by.Power.headlines[0].sentiment).toBe('negative');
    expect(d.record.sameDay).toEqual({ cases: 1, needed: 30, same: null });
  });

  test('today only: news is shown while the closing price is still missing', async () => {
    const d = (await get('/api/news/sectors?days=1')).body.data;
    expect(d).toMatchObject({ closedDays: 0, lastClose: null });
    expect(d.sectors.find((s) => s.sector === 'Banking')).toMatchObject({ newsCount: 1, movePct: null, relativePct: null });
    expect((await get('/api/news/sectors?days=7')).status).toBe(400);
  });
});

describe('World news job', () => {
  test('catch-up runs when stale, then waits; a missing key is not an error', async () => {
    const { checkWorldNewsFreshness, SCHEDULES } = await import('../src/jobs/marketJobs.js');
    expect(SCHEDULES.find((s) => s.job === 'news_world')).toBeTruthy();
    const spy = jest.spyOn(mlHttp, 'request').mockResolvedValue({ data: { status: 'completed', result: { status: 'not_configured', error: 'x' } } });
    const now = new Date('2026-12-15T20:00:00Z');
    expect((await checkWorldNewsFreshness(now)).action).toBe('not_configured');
    expect((await checkWorldNewsFreshness(new Date(now.getTime() + 600e3))).action).toBe('waiting');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({ url: '/ml/ingest/market/news_world' });
  });
});
