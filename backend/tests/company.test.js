import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// Synthetic fixtures shaped like the documents ml-service writes. Money in rupees (1 Cr = 1e7).
let app;
let cookie;
let clearMemoryCache;
const CR = 1e7;
const quarter = (symbol, iso, sales, netProfit) => ({
  symbol, source: 'econex_quarterly', asOfDate: iso, periodEnd: new Date(iso), currency: 'INR',
  pl: { layout: 'standard', sales: sales * CR, netProfit: netProfit * CR },
});

beforeAll(async () => {
  app = await startTestEnv();
  ({ clearMemoryCache } = await import('../src/utils/cache.js'));
  const db = mongoose.connection.db;
  await db.collection('companies').insertMany([
    { symbol: 'AAA', name: 'Alpha Energy', sector: 'Energy', inUniverse: true, description: 'Refines oil.' },
    { symbol: 'BBB', name: 'Beta Energy', sector: 'Energy', inUniverse: true },
    { symbol: 'CCC', name: 'Gamma Bank', sector: 'Banking', inUniverse: true },
  ]);
  await db.collection('stocks').insertMany([
    { symbol: 'AAA', kind: 'stock', name: 'Alpha Energy', sector: 'Energy', last: 1000, marketCap: 50000 * CR, freshness: 'EOD' },
    { symbol: 'BBB', kind: 'stock', name: 'Beta Energy', sector: 'Energy', last: 200, marketCap: 10000 * CR, freshness: 'EOD' },
    { symbol: 'CCC', kind: 'stock', name: 'Gamma Bank', sector: 'Banking', last: 500, marketCap: 30000 * CR, freshness: 'EOD' },
  ]);
  await db.collection('financialfundamentals').insertMany([
    { symbol: 'AAA', source: 'econex_statements', asOfDate: '2026-03-31', fiscalYear: 'FY26', periodEnd: new Date('2026-03-31'),
      isLatest: true, currency: 'INR', asOf: new Date('2026-12-12'), peTtm: 20.5,
      raw: { sharesOutstanding: 500e6, equity: 25000 * CR }, ratios: { roe: 0.12, roce: 0.11, pe: 22 }, notMeaningful: [] },
    { symbol: 'BBB', source: 'econex_statements', asOfDate: '2026-03-31', fiscalYear: 'FY26', periodEnd: new Date('2026-03-31'),
      isLatest: true, currency: 'INR', asOf: new Date('2026-12-12'), ratios: { roe: 0.2, roce: 0.25, pe: 10 }, notMeaningful: [] },
    { symbol: 'CCC', source: 'econex_statements', asOfDate: '2026-03-31', fiscalYear: 'FY26', periodEnd: new Date('2026-03-31'),
      isLatest: true, currency: 'INR', asOf: new Date('2026-12-12'), ratios: { roe: 0.15, roce: null }, notMeaningful: ['roce'] },
    { symbol: 'AAA', source: 'yahoo_key_statistics', asOf: new Date('2026-12-01'), asOfDate: '2026-12-01', metrics: { dividendYield: 0.004 } },
    quarter('AAA', '2026-09-30', 300, 30),
    quarter('AAA', '2026-06-30', 280, 25),
    quarter('AAA', '2025-09-30', 250, 20),
    quarter('BBB', '2026-09-30', 100, 10),
    quarter('BBB', '2025-12-31', 90, 9), // not 12 months before: no growth figure
  ]);
  await db.collection('esgmetrics').insertOne({
    symbol: 'AAA', fiscalYear: 'FY26', periodEnd: new Date('2026-03-31'), companyName: 'Alpha Energy',
    reportingBoundary: 'Standalone basis', raw: { employeesTotal: 5000, revenueCr: 9000 },
    profile: { paidUpCapitalCr: 500, activities: [{ activity: 'Manufacturing', shareOfTurnover: 0.9 }], group: [] },
  });
  const reg = await request(app).post('/api/auth/register').send({ name: 'Company User', email: 'company@example.com', password: 'secret123' });
  cookie = reg.headers['set-cookie'].find((c) => c.startsWith('econex_token='));
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => { jest.restoreAllMocks(); clearMemoryCache(); });

const get = (path) => request(app).get(path).set('Cookie', cookie);

describe('company page endpoints', () => {
  test('require authentication', async () => {
    expect((await request(app).get('/api/stocks/AAA/overview')).status).toBe(401);
  });

  test('overview: nine numbers, each with the basis it was computed on', async () => {
    const res = await get('/api/stocks/AAA/overview');
    expect(res.status).toBe(200);
    const s = res.body.data.summary;
    expect(s.pe).toEqual({ value: 20.5, basis: 'Market cap ÷ net profit of the last 4 quarters' });
    expect(s.bookValue.value).toBeCloseTo((25000 * CR) / 500e6); // 500
    expect(s.faceValue.value).toBeCloseTo((500 * CR) / 500e6); // 10
    expect(s.faceValue.basis).toMatch(/FY26 BRSR/);
    expect(s.dividendYield.value).toBe(0.004);
    expect(res.body.data.hasProfile).toBe(true);
    expect((await get('/api/stocks/ZZZ/overview')).status).toBe(404);
  });

  test('overview: a company that reports in dollars shows the provider’s P/E, and says so', async () => {
    const f = mongoose.connection.db.collection('financialfundamentals');
    await f.updateOne({ symbol: 'CCC', source: 'econex_statements' }, { $set: { currency: 'USD' } });
    expect((await get('/api/stocks/CCC/overview')).body.data.summary.pe.value).toBeNull();
    clearMemoryCache();
    await f.insertOne({ symbol: 'CCC', source: 'yahoo_key_statistics', asOf: new Date('2026-12-01'), asOfDate: '2026-12-01', metrics: { pe: 16.03 } });
    const { pe } = (await get('/api/stocks/CCC/overview')).body.data.summary;
    expect(pe.value).toBe(16.03);
    expect(pe.basis).toMatch(/Yahoo Finance.*USD/);
    await f.deleteOne({ symbol: 'CCC', source: 'yahoo_key_statistics' });
    await f.updateOne({ symbol: 'CCC', source: 'econex_statements' }, { $set: { currency: 'INR' } });
  });

  test('overview: P/E falls back to the latest year; face value needs a BRSR report', async () => {
    const s = (await get('/api/stocks/BBB/overview')).body.data.summary;
    expect(s.pe).toEqual({ value: 10, basis: 'Market cap ÷ net profit of FY26' });
    expect(s.faceValue.value).toBeNull();
    const bank = (await get('/api/stocks/CCC/overview')).body.data.summary;
    expect(bank.roce.notMeaningful).toBe(true);
  });

  test('profile: BRSR general disclosures, 404 when no report is loaded', async () => {
    const res = await get('/api/stocks/AAA/profile');
    expect(res.status).toBe(200);
    expect(res.body.data.profile.activities[0].activity).toBe('Manufacturing');
    expect(res.body.meta.freshness).toBe('ANNUAL');
    expect((await get('/api/stocks/BBB/profile')).status).toBe(404);
  });

  test('peers: same sector only, largest first, year-on-year quarter growth only for matching quarters', async () => {
    const res = await get('/api/stocks/AAA/peers');
    expect(res.status).toBe(200);
    const { rows, median, sector } = res.body.data;
    expect(sector).toBe('Energy');
    expect(rows.map((r) => r.symbol)).toEqual(['AAA', 'BBB']);
    expect(rows[0]).toMatchObject({ isSelf: true, pe: 20.5, netProfitQtrCr: 30, salesQtrCr: 300, marketCapCr: 50000 });
    expect(rows[0].salesGrowthQtr).toBeCloseTo(0.2); // 300 vs 250, Sep 2026 vs Sep 2025
    expect(rows[0].profitGrowthQtr).toBeCloseTo(0.5);
    expect(rows[1].salesGrowthQtr).toBeNull();
    expect(median.pe).toBeCloseTo(15.25);
  });

  test('financials also return stored quarters, newest first', async () => {
    const res = await get('/api/stocks/AAA/financials');
    expect(res.status).toBe(200);
    expect(res.body.data.quarters.map((q) => q.periodEnd.slice(0, 10))).toEqual(['2026-09-30', '2026-06-30', '2025-09-30']);
  });
});
