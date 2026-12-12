import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// Test fixtures only (synthetic values), shaped like the documents ml-service/src/esg writes.
let app;
let mlHttp;
let cookie;
let clearMemoryCache;
const computedAt = new Date('2026-12-12T10:00:00Z');
const pillars = (e, s, g) => ({
  E: { raw: e, adjusted: e, completeness: 1 }, S: { raw: s, adjusted: s, completeness: 1 }, G: { raw: g, adjusted: g, completeness: 1 },
});
const score = (symbol, sector, esgScore, extra = {}) => ({
  symbol, fiscalYear: 'FY25', methodologyVersion: 'esg-v1.1', sector, periodEnd: new Date('2025-03-31'), isLatest: true,
  rated: esgScore !== null, esgScore, completeness: 0.9, confidence: 0.8, reliabilityScore: 80, computedAt,
  pillars: pillars(esgScore ?? 50, 50, 50), indicatorScores: [{ key: 'ghgIntensity', percentile: 70 }], indicators: { ghgIntensity: 1 },
  ...extra,
});

beforeAll(async () => {
  app = await startTestEnv();
  ({ mlHttp } = await import('../src/integrations/mlService.client.js'));
  ({ clearMemoryCache } = await import('../src/utils/cache.js'));
  const db = mongoose.connection.db;
  await db.collection('companies').insertMany([
    { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'Information Technology', inUniverse: true },
    { symbol: 'INFY', name: 'Infosys', sector: 'Information Technology', inUniverse: true },
    { symbol: 'NTPC', name: 'NTPC', sector: 'Power', inUniverse: true },
    { symbol: 'EMPTY', name: 'No ESG Data Ltd', sector: 'Power', inUniverse: true },
  ]);
  await db.collection('esgscores').insertMany([
    score('TCS', 'Information Technology', 71.2, { rank: 1, methodScores: { weighted: 71.2, equal: 60, pca: 70 } }),
    score('INFY', 'Information Technology', 64.0, { rank: 2, methodScores: { weighted: 64, equal: 65, pca: 61 } }),
    score('NTPC', 'Power', null, { rated: false, notRatedReason: 'Only 20% disclosed' }),
    score('TCS', 'Information Technology', 66.0, { fiscalYear: 'FY24', periodEnd: new Date('2024-03-31'), isLatest: false }),
    score('TCS', 'Information Technology', 10, { methodologyVersion: 'esg-v0.9' }), // other version: never mixed in
  ]);
  await db.collection('esgmethodcomparisons').insertMany([
    { reportingCycle: 'FY24', methodologyVersion: 'esg-v1.1', ratedCompanies: 1 },
    { reportingCycle: 'FY25', methodologyVersion: 'esg-v1.1', ratedCompanies: 2, selected: 'weighted',
      agreement: [{ a: 'weighted', b: 'equal', spearman: -1 }] },
  ]);
  await db.collection('esgdataquality').insertMany([
    { symbol: 'TCS', fiscalYear: 'FY25', sector: 'Information Technology', isLatest: true, reliabilityScore: 82, band: 'High', issues: [] },
    { symbol: 'NTPC', fiscalYear: 'FY25', sector: 'Power', isLatest: true, reliabilityScore: 41, band: 'Low', issues: [{ type: 'missing' }] },
  ]);
  await db.collection('esgmetrics').insertOne({ symbol: 'TCS', fiscalYear: 'FY25', periodEnd: new Date('2025-03-31'),
    raw: { energyTotal: 100 }, sources: { energyTotal: { page: '41' } } });
  await db.collection('financialfundamentals').insertMany([
    { symbol: 'TCS', source: 'yahoo_key_statistics', asOf: new Date('2026-12-01'), asOfDate: '2026-12-01', metrics: { pe: 25 } },
    // newer, different source: must never be returned as key statistics
    { symbol: 'TCS', source: 'econex_statements', asOfDate: '2026-03-31', fiscalYear: 'FY26', periodEnd: new Date('2026-03-31'),
      isLatest: true, currency: 'INR', asOf: new Date('2026-12-12'), ratios: { roe: 0.48 }, financialQuality: { score: 67.8 } },
    { symbol: 'TCS', source: 'econex_statements', asOfDate: '2025-03-31', fiscalYear: 'FY25', periodEnd: new Date('2025-03-31'),
      isLatest: false, currency: 'INR', asOf: new Date('2026-12-12'), ratios: { roe: 0.5 } },
  ]);
  const reg = await request(app).post('/api/auth/register').send({ name: 'Esg User', email: 'esg@example.com', password: 'secret123' });
  cookie = reg.headers['set-cookie'].find((c) => c.startsWith('econex_token='));
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => { jest.restoreAllMocks(); clearMemoryCache(); });

describe('ESG endpoints', () => {
  test('require authentication', async () => {
    expect((await request(app).get('/api/esg/rankings')).status).toBe(401);
  });

  test('rankings: latest year of the current methodology only, rated first, with coverage', async () => {
    const res = await request(app).get('/api/esg/rankings').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((i) => i.symbol)).toEqual(['TCS', 'INFY', 'NTPC']);
    expect(res.body.data.items[0]).toMatchObject({ esgScore: 71.2, name: 'Tata Consultancy Services' });
    expect(res.body.data.items[0].indicatorScores).toBeUndefined();
    expect(res.body.data.coverage).toMatchObject({ universe: 4, withData: 3, rated: 2 });
    expect(res.body.meta).toMatchObject({ methodologyVersion: 'esg-v1.1', freshness: 'ANNUAL' });
  });

  test('rankings filter by sector and rated, sort ascending, validate input', async () => {
    const res = await request(app).get('/api/esg/rankings?sector=Information%20Technology&order=asc&include=rated').set('Cookie', cookie);
    expect(res.body.data.items.map((i) => i.symbol)).toEqual(['INFY', 'TCS']);
    expect((await request(app).get('/api/esg/rankings?sort=price').set('Cookie', cookie)).status).toBe(400);
  });

  test('company: latest score, reliability, reported numbers with sources, history', async () => {
    const res = await request(app).get('/api/esg/company/tcs').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.hasData).toBe(true);
    expect(res.body.data.latest.esgScore).toBe(71.2);
    expect(res.body.data.reliability.band).toBe('High');
    expect(res.body.data.reported.sources.energyTotal.page).toBe('41');
    expect(res.body.data.history.map((h) => h.fiscalYear)).toEqual(['FY25', 'FY24']);
  });

  test('company without ESG data is an honest empty state, unknown symbol is 404', async () => {
    const res = await request(app).get('/api/esg/company/EMPTY').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ hasData: false, latest: null, reliability: null });
    expect((await request(app).get('/api/esg/company/NOPE').set('Cookie', cookie)).status).toBe(404);
  });

  test('reliability list sorted weakest first with band counts', async () => {
    const res = await request(app).get('/api/esg/reliability').set('Cookie', cookie);
    expect(res.body.data.items.map((i) => i.symbol)).toEqual(['NTPC', 'TCS']);
    expect(res.body.data.bands).toEqual({ High: 1, Low: 1 });
    const low = await request(app).get('/api/esg/reliability?band=Low').set('Cookie', cookie);
    expect(low.body.data.items).toHaveLength(1);
  });

  test('rankings can be ordered by the equal-weight or PCA score', async () => {
    const eq = await request(app).get('/api/esg/rankings?method=equal&include=rated').set('Cookie', cookie);
    expect(eq.body.data.items.map((i) => i.symbol)).toEqual(['INFY', 'TCS']);
    expect(eq.body.data.method).toBe('equal');
    const pca = await request(app).get('/api/esg/rankings?method=pca&include=rated').set('Cookie', cookie);
    expect(pca.body.data.items.map((i) => i.symbol)).toEqual(['TCS', 'INFY']);
    expect((await request(app).get('/api/esg/rankings?method=magic').set('Cookie', cookie)).status).toBe(400);
  });

  test('method comparison returns the latest reporting cycle', async () => {
    const res = await request(app).get('/api/esg/methods').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ reportingCycle: 'FY25', ratedCompanies: 2, selected: 'weighted' });
  });

  test('sector summary: rated count, median, best and weakest', async () => {
    const res = await request(app).get('/api/esg/sectors').set('Cookie', cookie);
    const it = res.body.data.items.find((i) => i.sector === 'Information Technology');
    expect(it).toMatchObject({ companies: 2, rated: 2, median: 67.6, best: { symbol: 'TCS' }, weakest: { symbol: 'INFY' } });
    const power = res.body.data.items.find((i) => i.sector === 'Power');
    expect(power).toMatchObject({ companies: 1, rated: 0, median: null, best: null });
  });

  test('compare: 2 to 4 companies side by side, unknown symbols marked, input validated', async () => {
    const res = await request(app).get('/api/esg/compare?symbols=tcs,INFY,NOPE').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.companies.map((c) => c.company.symbol)).toEqual(['TCS', 'INFY', 'NOPE']);
    expect(res.body.data.companies[2]).toMatchObject({ hasData: false, unknown: true });
    expect(res.body.data.companies[0].history[0].basis).toBe('filing');
    expect((await request(app).get('/api/esg/compare?symbols=TCS').set('Cookie', cookie)).status).toBe(400);
    expect((await request(app).get('/api/esg/compare?symbols=A,B,C,D,E').set('Cookie', cookie)).status).toBe(400);
  });

  test('methodology is proxied from the ML service and degrades to 503', async () => {
    jest.spyOn(mlHttp, 'request').mockResolvedValueOnce({ data: { esg: { version: 'esg-v1.1' } } });
    const res = await request(app).get('/api/esg/methodology').set('Cookie', cookie);
    expect(res.body.data.esg.version).toBe('esg-v1.1');
    clearMemoryCache();
    jest.spyOn(mlHttp, 'request').mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect((await request(app).get('/api/esg/methodology').set('Cookie', cookie)).status).toBe(503);
  });
});

describe('our own financial ratios', () => {
  test('financials returns every fiscal year newest first with the Financial Quality score', async () => {
    const res = await request(app).get('/api/stocks/TCS/financials').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.years.map((y) => y.fiscalYear)).toEqual(['FY26', 'FY25']);
    expect(res.body.data.financialQuality.score).toBe(67.8);
    expect(res.body.meta.freshness).toBe('ANNUAL');
    expect((await request(app).get('/api/stocks/INFY/financials').set('Cookie', cookie)).status).toBe(404);
  });

  test('key statistics are filtered by source (regression: shared collection)', async () => {
    const res = await request(app).get('/api/stocks/TCS/fundamentals').set('Cookie', cookie);
    expect(res.body.data.source).toBe('yahoo_key_statistics');
    expect(res.body.data.metrics.pe).toBe(25);
  });
});
