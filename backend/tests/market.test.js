import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

let app;
let mlHttp;
let cookie;
let adminCookie;
let clearMemoryCache;

const now = new Date('2026-12-11T10:09:06Z');
const quote = (symbol, sector, changePct, extra = {}) => ({
  symbol, providerTicker: `${symbol}.NS`, kind: 'stock', name: `${symbol} Ltd`, sector,
  last: 100 + changePct, prevClose: 100, change: changePct, changePct, volume: 1000, tradedValue: 100000,
  marketCap: 1e12, quoteTime: now, fetchedAt: now, freshness: 'EOD', provider: 'yahoo', ...extra,
});

async function seed() {
  const db = mongoose.connection.db;
  await db.createCollection('historicalprices', { timeseries: { timeField: 'date', metaField: 'meta', granularity: 'hours' } });
  const bars = [];
  for (let i = 0; i < 400; i += 1) {
    const date = new Date(Date.UTC(2025, 10, 1) + i * 86400000);
    bars.push({ date, meta: { symbol: 'INFY', provider: 'yahoo' }, open: 100, high: 101, low: 99, close: 100 + i / 10, adjClose: 100 + i / 10, volume: 1000, src: i === 399 ? 'quote' : 'chart' });
  }
  // NIFTY 50 from day 10 only: the benchmark must start on the first day both series share.
  for (let i = 10; i < 400; i += 1) {
    const date = new Date(Date.UTC(2025, 10, 1) + i * 86400000);
    bars.push({ date, meta: { symbol: '^NSEI', provider: 'yahoo' }, open: 200, high: 201, low: 199, close: 200 + i, adjClose: 200 + i, volume: 0, src: 'chart' });
  }
  await db.collection('historicalprices').insertMany(bars);
  await db.collection('companies').insertMany([
    { symbol: 'INFY', name: 'Infosys Limited', sector: 'Information Technology', industry: 'IT Services', inUniverse: true },
    { symbol: 'M&M', name: 'Mahindra & Mahindra Limited', sector: 'Automobile', inUniverse: true },
  ]);
  await db.collection('stocks').insertMany([
    quote('INFY', 'Information Technology', 2.5, { name: 'Infosys Limited' }),
    quote('TCS', 'Information Technology', -1.0, { marketCap: 2e12 }),
    quote('M&M', 'Automobile', 0.5),
    { symbol: '^NSEI', kind: 'broad', name: 'NIFTY 50', last: 25000, changePct: 0.3, quoteTime: now },
  ]);
  // Two symbols, TCS newer: if a query ever dropped its { symbol } filter it would return TCS for INFY.
  await db.collection('financialfundamentals').insertMany([
    { symbol: 'INFY', source: 'yahoo_key_statistics', asOf: now, metrics: { pe: 25 } },
    { symbol: 'TCS', source: 'yahoo_key_statistics', asOf: new Date(now.getTime() + 1000), metrics: { pe: 30 } },
  ]);
  await db.collection('marketsnapshots').insertOne({
    asOf: now, fetchedAt: now, sessionDate: '2026-12-11', freshness: 'EOD', provider: 'yahoo', universeSize: 3, quotedCount: 3,
    indices: [{ symbol: '^NSEI', name: 'NIFTY 50', last: 25000, changePct: 0.3 }],
    breadth: { advances: 2, declines: 1, unchanged: 0, total: 3, adRatio: 2 },
    gainers: Array.from({ length: 10 }, (_, i) => ({ symbol: `G${i}`, changePct: 10 - i })),
    losers: Array.from({ length: 10 }, (_, i) => ({ symbol: `L${i}`, changePct: -10 + i })),
    mostActiveByVolume: [{ symbol: 'INFY' }], mostActiveByValue: [{ symbol: 'TCS' }],
    sectorPerformance: [{ sector: 'Information Technology', avgChangePct: 0.75 }],
    volatility: { indiaVix: 13.2, nifty20dRealizedVolPct: 11.0 },
  });
}

async function login(email, role = 'user') {
  const reg = await request(app).post('/api/auth/register').send({ name: 'Test User', email, password: 'secret123' });
  if (role === 'admin') {
    await mongoose.connection.db.collection('users').updateOne({ email }, { $set: { role: 'admin' } });
  }
  return reg.headers['set-cookie'].find((c) => c.startsWith('econex_token='));
}

beforeAll(async () => {
  app = await startTestEnv();
  ({ mlHttp } = await import('../src/integrations/mlService.client.js'));
  ({ clearMemoryCache } = await import('../src/utils/cache.js'));
  await seed();
  cookie = await login('user@example.com');
  adminCookie = await login('admin@example.com', 'admin');
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => { jest.restoreAllMocks(); clearMemoryCache(); });

describe('market endpoints', () => {
  test('require authentication', async () => {
    expect((await request(app).get('/api/market/overview')).status).toBe(401);
  });

  test('overview returns snapshot data with provenance meta', async () => {
    const res = await request(app).get('/api/market/overview').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.gainers).toHaveLength(5);
    expect(res.body.data.breadth.adRatio).toBe(2);
    expect(res.body.meta).toMatchObject({ freshness: 'EOD', sessionDate: '2026-12-11' });
    expect(res.body.meta.source).toMatch(/Yahoo/);
    expect(res.body.meta.scope).toMatch(/3\/3/);
  });

  test('gainers/losers respect limit and validation', async () => {
    const g = await request(app).get('/api/market/gainers?limit=3').set('Cookie', cookie);
    expect(g.body.data.map((x) => x.symbol)).toEqual(['G0', 'G1', 'G2']);
    expect((await request(app).get('/api/market/losers').set('Cookie', cookie)).body.data).toHaveLength(10);
    expect((await request(app).get('/api/market/gainers?limit=50').set('Cookie', cookie)).status).toBe(400);
  });

  test('active stocks and sectors', async () => {
    const a = await request(app).get('/api/market/active-stocks').set('Cookie', cookie);
    expect(a.body.data.byValue[0].symbol).toBe('TCS');
    const s = await request(app).get('/api/market/sectors').set('Cookie', cookie);
    expect(s.body.data[0].sector).toBe('Information Technology');
  });
});

describe('stock endpoints', () => {
  test('list filters by sector, sorts, paginates and excludes indices', async () => {
    const res = await request(app).get('/api/stocks?sector=Information%20Technology&sort=changePct&order=asc').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((s) => s.symbol)).toEqual(['TCS', 'INFY']);
    expect(res.body.data.sectors).toEqual(['Automobile', 'Information Technology']);
    const all = await request(app).get('/api/stocks?limit=2&page=2&sort=symbol&order=asc').set('Cookie', cookie);
    expect(all.body.data).toMatchObject({ total: 3, pages: 2 });
    expect(all.body.data.items.map((s) => s.symbol)).toEqual(['TCS']);
  });

  test('search is regex-escaped (no injection) and case-insensitive', async () => {
    const res = await request(app).get('/api/stocks?search=m%26m').set('Cookie', cookie);
    expect(res.body.data.items.map((s) => s.symbol)).toEqual(['M&M']);
    const weird = await request(app).get('/api/stocks?search=.*').set('Cookie', cookie);
    expect(weird.body.data.total).toBe(0);
  });

  test('benchmark: stock and NIFTY 50 rebased to 100 on the first common day', async () => {
    const res = await request(app).get('/api/stocks/INFY/benchmark?range=MAX').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const { lines, points, missing } = res.body.data;
    expect(lines.map((l) => [l.symbol, l.role])).toEqual([['INFY', 'stock'], ['^NSEI', 'market']]);
    expect(missing).toEqual([]);
    expect(points[0]).toEqual({ date: '2025-11-11', INFY: 100, '^NSEI': 100 });
    expect(points).toHaveLength(390);
    expect(points.at(-1).INFY).toBeCloseTo((139.9 / 101) * 100, 1);
    expect(lines[1].changePct).toBeCloseTo((599 / 210 - 1) * 100, 1);
    expect((await request(app).get('/api/stocks/NOPE/benchmark').set('Cookie', cookie)).status).toBe(404);
  });

  test('rejects unknown sort fields', async () => {
    expect((await request(app).get('/api/stocks?sort=password').set('Cookie', cookie)).status).toBe(400);
  });

  test('detail joins company, quote and fundamentals; unknown symbol 404', async () => {
    const res = await request(app).get('/api/stocks/infy').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.company.name).toBe('Infosys Limited');
    expect(res.body.data.quote.changePct).toBe(2.5);
    expect(res.body.data.fundamentals.symbol).toBe('INFY');
    expect(res.body.data.fundamentals.metrics.pe).toBe(25);
    expect((await request(app).get('/api/stocks/NOPE').set('Cookie', cookie)).status).toBe(404);
    expect((await request(app).get('/api/stocks/bad$sym').set('Cookie', cookie)).status).toBe(400);
  });

  test('history returns the requested range and flags patched bars', async () => {
    const res = await request(app).get('/api/stocks/INFY/history?range=1M').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const { bars } = res.body.data;
    expect(bars.length).toBe(32); // last date minus 31 days, inclusive
    expect(bars.at(-1).patched).toBe(true);
    expect(bars[0].patched).toBeUndefined();
    const max = await request(app).get('/api/stocks/INFY/history?range=MAX').set('Cookie', cookie);
    expect(max.body.data.bars).toHaveLength(400);
  });

  test('technicals proxied to ML service and cached', async () => {
    const spy = jest.spyOn(mlHttp, 'request').mockResolvedValue({ data: { symbol: 'INFY', asOf: '2026-12-11', series: [] } });
    const a = await request(app).get('/api/stocks/INFY/technicals?range=6M').set('Cookie', cookie);
    const b = await request(app).get('/api/stocks/INFY/technicals?range=6M').set('Cookie', cookie);
    expect(a.status).toBe(200);
    expect(b.body.data.symbol).toBe('INFY');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ url: '/ml/stocks/technicals', data: { symbol: 'INFY', range: '6M' } }));
  });

  test('technicals degrade to 503 when ML service is down', async () => {
    const res = await request(app).get('/api/stocks/INFY/technicals?range=1Y').set('Cookie', cookie);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('ML_UNAVAILABLE');
  });
});

describe('admin endpoints', () => {
  test('job trigger requires admin role', async () => {
    expect((await request(app).post('/api/admin/jobs/quotes').set('Cookie', cookie)).status).toBe(403);
  });

  test('admin can trigger a job (background mode without Redis); invalid job rejected', async () => {
    jest.spyOn(mlHttp, 'request').mockResolvedValue({ data: { status: 'completed', durationSec: 1 } });
    const res = await request(app).post('/api/admin/jobs/quotes').set('Cookie', adminCookie);
    expect(res.status).toBe(202);
    expect(res.body.data).toMatchObject({ job: 'quotes', mode: 'background' });
    expect((await request(app).post('/api/admin/jobs/drop_db').set('Cookie', adminCookie)).status).toBe(400);
  });
});

describe('market data missing', () => {
  test('overview returns 503 DATA_NOT_READY when no snapshot exists', async () => {
    await mongoose.connection.db.collection('marketsnapshots').deleteMany({});
    const res = await request(app).get('/api/market/overview').set('Cookie', cookie);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATA_NOT_READY');
  });
});
