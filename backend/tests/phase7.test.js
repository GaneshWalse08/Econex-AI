import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// Made-up companies, prices and ML replies only. Portfolios are Node-owned user data.
let app;
let mlHttp;
let clearMemoryCache;
let alice;
let bob;
const at = new Date('2026-12-16T10:00:00Z');
const answers = { goal: 'growth', horizon: 'over10', emergencyFund: 'full', incomeStability: 'stable', savingsShare: 'small', dropReaction: 'wait',
  lossTolerance: '20', experience: 'some', esgImportance: 'high', esgFocus: 'balanced', minEsg: 'none', amount: 50000, preferredSectors: [], avoidedSectors: [] };
const built = {
  methods: { equal: { method: 'equal', label: 'Equal split', holdings: [{ symbol: 'AAA', shares: 10, price: 100, value: 1000, weight: 0.5 }], cash: 0, facts: {} } },
  stocks: ['AAA', 'BBB'], leftOut: [], limits: { maxStock: 0.5, maxSector: 1, keep: [], notes: [] }, pricesAsOf: '2026-12-16', generatedAt: 'x',
};
const tracked = { series: [{ date: '2026-12-15', value: 2000, nifty: 2000 }, { date: '2026-12-16', value: 2100, nifty: 2050 }], change: 0.05, niftyChange: 0.025, missing: [] };
const reg = async (email) => (await request(app).post('/api/auth/register').send({ name: 'Phase Seven', email, password: 'secret123' }))
  .headers['set-cookie'].find((c) => c.startsWith('econex_token='));
const mlReply = (data) => jest.spyOn(mlHttp, 'request').mockResolvedValue({ data });

beforeAll(async () => {
  app = await startTestEnv();
  ({ mlHttp } = await import('../src/integrations/mlService.client.js'));
  ({ clearMemoryCache } = await import('../src/utils/cache.js'));
  const db = mongoose.connection.db;
  await db.collection('companies').insertMany([{ symbol: 'AAA', name: 'Aaa Bank', sector: 'Banking', inUniverse: true }, { symbol: 'BBB', name: 'Bbb Power', sector: 'Power', inUniverse: true }]);
  await db.collection('stocks').insertMany([{ symbol: 'AAA', kind: 'stock', last: 110, quoteTime: at }, { symbol: 'BBB', kind: 'stock', last: 45, quoteTime: at }]);
  await db.collection('historicalprices').insertOne({ date: new Date('2026-12-16T00:00:00Z'), meta: { symbol: '^NSEI' }, adjClose: 25000 });
  alice = await reg('p7a@example.com');
  bob = await reg('p7b@example.com');
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => { jest.restoreAllMocks(); clearMemoryCache(); });

describe('building a portfolio', () => {
  test('needs a login and checks the input before calling the ML service', async () => {
    expect((await request(app).post('/api/portfolios/optimize').send({ symbols: ['AAA', 'BBB'], amount: 5000 })).status).toBe(401);
    const spy = jest.spyOn(mlHttp, 'request');
    for (const body of [{ symbols: ['AAA'], amount: 5000 }, { symbols: ['AAA', 'AAA'], amount: 5000 }, { symbols: ['AAA', 'BBB'], amount: 50 },
      { symbols: ['AAA', 'BBB'], amount: 5000, keep: ['CCC'] }, { symbols: ['AAA', 'BBB'], amount: 5000, maxStock: 2 }]) {
      expect((await request(app).post('/api/portfolios/optimize').set('Cookie', alice).send(body)).status).toBe(400);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  test('passes the limits on and adds company names', async () => {
    const spy = mlReply(built);
    const res = await request(app).post('/api/portfolios/optimize').set('Cookie', alice).send({ symbols: ['aaa', 'BBB'], amount: 5000, keep: ['AAA'] });
    expect(res.status).toBe(200);
    expect(spy.mock.calls[0][0]).toMatchObject({ url: '/ml/portfolio/optimize', data: { symbols: ['AAA', 'BBB'], keep: ['AAA'], amount: 5000, maxStock: 0.2, maxSector: 0.4 } });
    expect(res.body.data.methods.equal.holdings[0].name).toBe('Aaa Bank');
  });

  test('an ML error reaches the page as a clear message', async () => {
    jest.spyOn(mlHttp, 'request').mockRejectedValue({ response: { status: 400, data: { detail: 'No price for: BBB' } } });
    const res = await request(app).post('/api/portfolios/optimize').set('Cookie', alice).send({ symbols: ['AAA', 'BBB'], amount: 5000 });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('No price for: BBB');
  });
});

describe('suggested portfolios', () => {
  test('"for you" asks for a profile first, then sends only the ranking answers', async () => {
    const spy = mlReply({ ...built, kind: 'for_you', method: 'esg_tilt', picks: [{ symbol: 'AAA', sector: 'Banking', matchScore: 0.9 }] });
    expect((await request(app).post('/api/portfolios/suggest').set('Cookie', bob).send({ kind: 'for_you', amount: 50000 })).body.meta.needsProfile).toBe(true);
    await request(app).put('/api/investor/profile').set('Cookie', bob).send(answers).expect(200);
    const res = await request(app).post('/api/portfolios/suggest').set('Cookie', bob).send({ kind: 'for_you', amount: 50000 });
    expect(res.status).toBe(200);
    const sent = spy.mock.calls.at(-1)[0].data;
    expect(sent.profile).toMatchObject({ goal: 'growth', esgImportance: 'high' });
    expect(sent.profile).not.toHaveProperty('dropReaction');
    expect(JSON.stringify(sent)).not.toMatch(/p7b@example|userId/);
    expect(res.body.data.picks[0].name).toBe('Aaa Bank');
  });

  test('the ready-made drafts: names added, asked from the ML service once, and a draft can be divided', async () => {
    expect((await request(app).get('/api/portfolios/drafts')).status).toBe(401);
    const spy = mlReply({ drafts: [{ kind: 'greenest', holdings: [{ symbol: 'AAA', weight: 0.6 }, { symbol: 'BBB', weight: 0.4 }], facts: {} }], marketVolatility: 0.15, pricesAsOf: '2026-12-16', generatedAt: 'x' });
    const res = await request(app).get('/api/portfolios/drafts').set('Cookie', alice);
    expect(res.status).toBe(200);
    expect(res.body.data.drafts[0].holdings.map((h) => h.name)).toEqual(['Aaa Bank', 'Bbb Power']);
    await request(app).get('/api/portfolios/drafts').set('Cookie', bob).expect(200);
    expect(spy).toHaveBeenCalledTimes(1);
    mlReply({ ...built, kind: 'greenest', method: 'equal', stocks: ['AAA'], tooDear: [{ symbol: 'BBB', price: 45 }] });
    const one = await request(app).post('/api/portfolios/suggest').set('Cookie', alice).send({ kind: 'greenest', amount: 5000 });
    expect(one.body.data.names.BBB).toBe('Bbb Power');
    expect((await request(app).post('/api/portfolios/suggest').set('Cookie', alice).send({ kind: 'get_rich', amount: 5000 })).status).toBe(400);
  });

  test('a sector suggestion needs a sector', async () => {
    expect((await request(app).post('/api/portfolios/suggest').set('Cookie', alice).send({ kind: 'sector', amount: 50000 })).status).toBe(400);
  });
});

describe('saved portfolios', () => {
  let id;
  test('save: prices checked by the server, followed from the latest trading day', async () => {
    mlReply(tracked);
    const bad = await request(app).post('/api/portfolios').set('Cookie', alice).send({ name: 'X', holdings: [{ symbol: 'ZZZ', shares: 1 }] });
    expect(bad.status).toBe(400);
    const res = await request(app).post('/api/portfolios').set('Cookie', alice)
      .send({ name: 'My first', source: 'optimizer', method: 'min_risk', holdings: [{ symbol: 'AAA', shares: 10 }, { symbol: 'BBB', shares: 20 }], cash: 100, settings: { amount: 2000 } });
    expect(res.status).toBe(200);
    const p = res.body.data;
    id = p._id;
    expect(p).toMatchObject({ name: 'My first', startedOn: '2026-12-16', valueAtStart: 2100, valueNow: 2100, change: 0 });
    expect(p.holdings[0]).toMatchObject({ symbol: 'AAA', name: 'Aaa Bank', priceAtStart: 110 });
    expect(p.track.series).toHaveLength(2);
    expect(p).not.toHaveProperty('userId');
  });

  test('value now uses the latest price; the list shows it', async () => {
    await mongoose.connection.db.collection('stocks').updateOne({ symbol: 'AAA' }, { $set: { last: 121 } });
    const res = await request(app).get('/api/portfolios').set('Cookie', alice);
    expect(res.body.data.portfolios[0]).toMatchObject({ valueNow: 2210, change: 2210 / 2100 - 1 });
  });

  test('other users cannot see, change or delete it', async () => {
    expect((await request(app).get(`/api/portfolios/${id}`).set('Cookie', bob)).status).toBe(404);
    expect((await request(app).patch(`/api/portfolios/${id}`).set('Cookie', bob).send({ name: 'Mine' })).status).toBe(404);
    expect((await request(app).delete(`/api/portfolios/${id}`).set('Cookie', bob)).status).toBe(404);
    expect((await request(app).get('/api/portfolios').set('Cookie', bob)).body.data.portfolios).toHaveLength(0);
  });

  test('renaming keeps the start; new holdings restart the record', async () => {
    mlReply(tracked);
    await mongoose.connection.db.collection('historicalprices').insertOne({ date: new Date('2026-12-17T00:00:00Z'), meta: { symbol: '^NSEI' }, adjClose: 25100 });
    let p = (await request(app).patch(`/api/portfolios/${id}`).set('Cookie', alice).send({ name: 'Renamed' })).body.data;
    expect(p).toMatchObject({ name: 'Renamed', startedOn: '2026-12-16' });
    p = (await request(app).patch(`/api/portfolios/${id}`).set('Cookie', alice).send({ holdings: [{ symbol: 'BBB', shares: 5 }] })).body.data;
    expect(p).toMatchObject({ startedOn: '2026-12-17', valueAtStart: 325 });
  });

  test('when the ML service is down the holdings still show, without the history', async () => {
    jest.spyOn(mlHttp, 'request').mockRejectedValue(new Error('down'));
    const res = await request(app).get(`/api/portfolios/${id}`).set('Cookie', alice);
    expect(res.status).toBe(200);
    expect(res.body.data.track).toBeNull();
    expect(res.body.meta.trackError).toBeTruthy();
  });

  test('improve: checks the input, sends the stored shares, adds names, and only for the owner', async () => {
    const improved = { goal: 'min_risk', sectors: { AAA: 'Banking', BBB: 'Power' }, trades: [{ symbol: 'BBB', action: 'sell' }, { symbol: 'AAA', action: 'buy' }],
      before: { holdings: [{ symbol: 'BBB' }], facts: {} }, after: { holdings: [{ symbol: 'AAA' }], facts: {}, cash: 5 },
      weak: [{ symbol: 'BBB', reasons: [], alternatives: [{ symbol: 'AAA', rank: 1 }] }], pricesAsOf: '2026-12-16', generatedAt: 'x' };
    const spy = mlReply(improved);
    for (const body of [{ goal: 'guess' }, { add: ['AAA'], drop: ['AAA'] }, { maxStock: 3 }, { extra: -1 }]) {
      expect((await request(app).post(`/api/portfolios/${id}/improve`).set('Cookie', alice).send(body)).status).toBe(400);
    }
    expect(spy).not.toHaveBeenCalled();
    expect((await request(app).post(`/api/portfolios/${id}/improve`).set('Cookie', bob).send({})).status).toBe(404);
    const res = await request(app).post(`/api/portfolios/${id}/improve`).set('Cookie', alice).send({ goal: 'min_risk', add: ['aaa'], drop: ['CCC'], keep: ['ZZZ'] });
    expect(res.status).toBe(200);
    expect(spy.mock.calls[0][0]).toMatchObject({ url: '/ml/portfolio/improve',
      data: { holdings: [{ symbol: 'BBB', shares: 5 }], cash: 100, goal: 'min_risk', add: ['AAA'], drop: [], keep: [], profile: null, maxStock: 0.2 } });
    expect(res.body.data).toMatchObject({ profileUsed: false, portfolio: { id, name: 'Renamed' } });
    expect(res.body.data.trades[0].name).toBe('Bbb Power');
    expect(res.body.data.weak[0].alternatives[0].name).toBe('Aaa Bank');
  });

  test('repeated stocks and bad ids are refused; delete works', async () => {
    expect((await request(app).post('/api/portfolios').set('Cookie', alice).send({ name: 'R', holdings: [{ symbol: 'AAA', shares: 1 }, { symbol: 'aaa', shares: 2 }] })).status).toBe(400);
    expect((await request(app).get('/api/portfolios/not-an-id').set('Cookie', alice)).status).toBe(400);
    const res = await request(app).delete(`/api/portfolios/${id}`).set('Cookie', alice);
    expect(res.body.data.portfolios).toHaveLength(0);
  });
});

describe('past-data test', () => {
  test('says so when it has not been run', async () => {
    const res = await request(app).get('/api/portfolios/evaluation').set('Cookie', alice);
    expect(res.body).toMatchObject({ data: null, meta: { tested: false } });
  });
});
