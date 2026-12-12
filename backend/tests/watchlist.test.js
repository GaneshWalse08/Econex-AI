import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// Synthetic quotes only. The watchlist is Node-owned user data.
let app;
let alice;
let bob;
const now = new Date('2026-12-11T10:00:00Z');

beforeAll(async () => {
  app = await startTestEnv();
  await mongoose.connection.db.collection('stocks').insertMany([
    { symbol: 'INFY', kind: 'stock', name: 'Infosys', last: 1500, changePct: 1.2, quoteTime: now },
    { symbol: 'M&M', kind: 'stock', name: 'Mahindra', last: 3000, changePct: -0.4, quoteTime: now },
    { symbol: '^NSEI', kind: 'broad', name: 'NIFTY 50', last: 25000, quoteTime: now },
  ]);
  const reg = async (email) => (await request(app).post('/api/auth/register').send({ name: 'Watch User', email, password: 'secret123' }))
    .headers['set-cookie'].find((c) => c.startsWith('econex_token='));
  alice = await reg('alice@example.com');
  bob = await reg('bob@example.com');
});
afterAll(async () => { await stopTestEnv(); });

describe('watchlist', () => {
  test('requires authentication', async () => {
    expect((await request(app).get('/api/watchlist')).status).toBe(401);
    expect((await request(app).post('/api/watchlist').send({ symbol: 'INFY' })).status).toBe(401);
  });

  test('starts empty, adds stocks with their latest quote, ignores duplicates', async () => {
    expect((await request(app).get('/api/watchlist').set('Cookie', alice)).body.data.items).toEqual([]);
    await request(app).post('/api/watchlist').set('Cookie', alice).send({ symbol: 'infy' });
    const res = await request(app).post('/api/watchlist').set('Cookie', alice).send({ symbol: 'M&M' });
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((i) => i.symbol)).toEqual(['M&M', 'INFY']);
    expect(res.body.data.items[1].quote).toMatchObject({ last: 1500, changePct: 1.2 });
    const again = await request(app).post('/api/watchlist').set('Cookie', alice).send({ symbol: 'INFY' });
    expect(again.body.data.items).toHaveLength(2);
  });

  test('only real stocks can be added; input is validated', async () => {
    expect((await request(app).post('/api/watchlist').set('Cookie', alice).send({ symbol: 'NOPE' })).status).toBe(404);
    expect((await request(app).post('/api/watchlist').set('Cookie', alice).send({ symbol: '^NSEI' })).status).toBe(404);
    expect((await request(app).post('/api/watchlist').set('Cookie', alice).send({ symbol: '$where' })).status).toBe(400);
    expect((await request(app).post('/api/watchlist').set('Cookie', alice).send({})).status).toBe(400);
  });

  test('each user sees only their own list; remove works', async () => {
    expect((await request(app).get('/api/watchlist').set('Cookie', bob)).body.data.items).toEqual([]);
    const res = await request(app).delete('/api/watchlist/INFY').set('Cookie', alice);
    expect(res.body.data.items.map((i) => i.symbol)).toEqual(['M&M']);
    expect((await request(app).delete('/api/watchlist/INFY').set('Cookie', bob)).status).toBe(200);
  });
});
