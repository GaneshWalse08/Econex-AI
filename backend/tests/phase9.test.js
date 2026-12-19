import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { clearDB, startTestEnv, stopTestEnv } from './helpers.js';

/** Phase 9: the models API, the daily check, login sessions and the security of every route. Made-up people and numbers. */
let app;
beforeAll(async () => { app = await startTestEnv(); });
afterAll(async () => { await stopTestEnv(); });
beforeEach(async () => { await clearDB(); });

const db = () => mongoose.connection.db;
const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('econex_token='))?.split(';')[0];
const signUp = async (email = 'asha@example.com') => cookieOf(await request(app).post('/api/auth/register').send({ name: 'Asha Rao', email, password: 'secret123' }));
const me = (cookie) => request(app).get('/api/auth/me').set('Cookie', cookie);
const sidOf = (cookie) => jwt.decode(cookie.split('=')[1]).sid;

describe('GET /api/models', () => {
  const check = (day, status, extra = {}) => ({ _id: day, checkedAt: new Date(`${day}T13:45:00Z`), status, jobs: [], inputs: [], freshness: [], files: {}, attention: [], errors: {}, ...extra });

  test('returns the newest check and the days before it, oldest first', async () => {
    await db().collection('modelchecks').insertMany([
      check('2026-12-18', 'ok'), check('2026-12-19', 'look', { jobs: [{ key: 'energy', ours: 0.5, gate: 'passed' }] }), check('2026-12-17', 'problem')]);
    const { data } = (await request(app).get('/api/models').set('Cookie', await signUp())).body;
    expect(data.check).toMatchObject({ status: 'look', jobs: [{ key: 'energy', ours: 0.5, gate: 'passed' }] });
    expect(data.history.map((h) => [h.day, h.status])).toEqual([['2026-12-17', 'problem'], ['2026-12-18', 'ok'], ['2026-12-19', 'look']]);
  });

  test('before the first check it says so instead of inventing one', async () => {
    const res = await request(app).get('/api/models').set('Cookie', await signUp());
    expect(res.body.data).toEqual({ check: null, history: [] });
  });
});

describe('daily model check', () => {
  test('runs when none was stored for a day, not again straight away, and not when it is fresh', async () => {
    const { mlClient } = await import('../src/integrations/mlService.client.js');
    const { checkModelsFreshness, SCHEDULES } = await import('../src/jobs/marketJobs.js');
    const spy = jest.spyOn(mlClient, 'ingest').mockResolvedValue({ status: 'completed', result: { status: 'ok' } });
    const now = new Date('2026-12-19T15:00:00Z');
    const later = (h) => new Date(now.getTime() + h * 3600e3);
    expect((await checkModelsFreshness(now)).action).toBe('ran');
    expect(spy).toHaveBeenCalledWith('model_check');
    expect((await checkModelsFreshness(later(1))).action).toBe('waiting');
    await db().collection('modelchecks').insertOne({ _id: '2026-12-19', checkedAt: later(1) });
    expect((await checkModelsFreshness(later(8))).action).toBe('fresh');
    spy.mockRejectedValue(new Error('down'));
    expect((await checkModelsFreshness(later(40))).action).toBe('failed');
    expect(SCHEDULES.filter((s) => s.job === 'model_check')).toHaveLength(1);
    spy.mockRestore();
  });

  test('the backend and the ML service know the same jobs', async () => {
    const { jobParam } = await import('../src/validators/market.validators.js');
    const { SCHEDULES } = await import('../src/jobs/marketJobs.js');
    const python = readFileSync(new URL('../../ml-service/src/api/market.py', import.meta.url), 'utf8');
    const theirs = [...python.match(/JobName = Literal\[(.*?)\]/s)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]).sort();
    expect([...jobParam.shape.job.options].sort()).toEqual(theirs);
    expect(SCHEDULES.every((s) => theirs.includes(s.job))).toBe(true);
  });
});

describe('login sessions', () => {
  test('a copied cookie stops working at logout; other logins stay', async () => {
    const first = await signUp();
    const second = cookieOf(await request(app).post('/api/auth/login').send({ email: 'asha@example.com', password: 'secret123' }));
    expect(sidOf(first)).not.toBe(sidOf(second));
    await request(app).post('/api/auth/logout').set('Cookie', first);
    expect((await me(first)).status).toBe(401);
    expect((await me(second)).status).toBe(200);
  });

  test('log out everywhere ends every login of this account only', async () => {
    const [mine, other] = [await signUp(), await signUp('ravi@example.com')];
    const phone = cookieOf(await request(app).post('/api/auth/login').send({ email: 'asha@example.com', password: 'secret123' }));
    const res = await request(app).post('/api/auth/logout-everywhere').set('Cookie', mine);
    expect(res.body.data).toEqual({ loggedOut: true, sessions: 2 });
    expect([(await me(mine)).status, (await me(phone)).status, (await me(other)).status]).toEqual([401, 401, 200]);
  });

  test('forged, unsigned, old-style, borrowed and expired tokens are refused', async () => {
    const cookie = await signUp();
    const p = jwt.decode(cookie.split('=')[1]);
    const otherSid = sidOf(await signUp('ravi@example.com'));
    const sign = (payload, secret = process.env.JWT_SECRET, options = { algorithm: 'HS256' }) => `econex_token=${jwt.sign(payload, secret, options)}`;
    const { iat, exp, ...claims } = p;
    const bad = [
      sign(claims, 'another-secret-another-secret-12345'), sign(claims, '', { algorithm: 'none' }), sign({ sub: p.sub, tv: p.tv }),
      sign({ ...claims, sid: otherSid }), sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 5 }), sign({ ...claims, sid: { $ne: null } })];
    for (const c of bad) expect((await me(c)).status).toBe(401);
    expect((await me(sign(claims))).status).toBe(200); // the same method with the right secret works, so the refusals above mean something
    await db().collection('sessions').updateOne({ _id: p.sid }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await me(cookie)).status).toBe(401); // past its end, even before MongoDB removes it
  });

  test('the token and the session hold no personal details', async () => {
    const cookie = await signUp();
    expect(Object.keys(jwt.decode(cookie.split('=')[1])).sort()).toEqual(['exp', 'iat', 'sid', 'sub', 'tv']);
    expect(Object.keys(await db().collection('sessions').findOne({})).sort()).toEqual(['_id', 'createdAt', 'expiresAt', 'userId']);
  });

  test('wrong passwords for one account are limited, whatever the address; another account is not affected', async () => {
    await signUp();
    await signUp('ravi@example.com');
    process.env.TEST_RATE_LIMITS = 'on';
    try {
      const login = (email, password, ip) => request(app).post('/api/auth/login').set('X-Forwarded-For', ip).send({ email, password });
      const codes = [];
      for (let i = 0; i < 11; i += 1) codes.push((await login('ASHA@example.com', 'wrong999', `10.0.0.${i}`)).status);
      expect(codes).toEqual([...Array(10).fill(401), 429]);
      expect((await login('ravi@example.com', 'secret123', '10.0.0.1')).status).toBe(200);
    } finally {
      delete process.env.TEST_RATE_LIMITS;
    }
  });
});

describe('every route', () => {
  const PUBLIC = ['POST /auth/register', 'POST /auth/login', 'POST /auth/logout', 'GET /health'];

  /** Reads routes/index.js, so a route added later is tested without changing this file. */
  async function routes() {
    const text = readFileSync(new URL('../src/routes/index.js', import.meta.url), 'utf8');
    const files = Object.fromEntries([...text.matchAll(/import (\w+) from '\.\/(.+?)'/g)].map((m) => [m[1], m[2]]));
    const out = [];
    for (const [, prefix, name] of text.matchAll(/router\.use\('(.+?)', (\w+)\)/g)) {
      const router = (await import(`../src/routes/${files[name]}`)).default;
      for (const { route } of router.stack.filter((l) => l.route)) {
        for (const method of Object.keys(route.methods)) out.push({ method, path: `${prefix === '/' ? '' : prefix}${route.path === '/' ? '' : route.path}`.replace(/:\w+/g, 'x') });
      }
    }
    return out;
  }

  test('needs a login, except the four that cannot', async () => {
    const all = await routes();
    expect(all.length).toBeGreaterThan(40);
    const open = [];
    for (const r of all) {
      const res = await request(app)[r.method](`/api${r.path}`).send({});
      if (res.status !== 401) open.push(`${r.method.toUpperCase()} ${r.path}`);
    }
    expect(open.sort()).toEqual([...PUBLIC].sort());
  });

  test('admin routes refuse ordinary users, also when the body asks for the admin role', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Asha Rao', email: 'asha@example.com', password: 'secret123', role: 'admin' });
    expect(res.body.data?.user.role ?? 'user').toBe('user');
    const cookie = cookieOf(res) ?? await signUp('b@example.com');
    for (const r of (await routes()).filter((x) => x.path.startsWith('/admin'))) {
      const job = r.path.replace('/x', '/model_check');
      expect((await request(app)[r.method](`/api${job}`).set('Cookie', cookie)).status).toBe(403);
    }
  });

  test('one person cannot read, change or delete what belongs to another', async () => {
    const [mine, other] = [await signUp(), await signUp('ravi@example.com')];
    const { _id: owner } = await db().collection('users').findOne({ email: 'asha@example.com' });
    const at = new Date();
    const pf = new mongoose.Types.ObjectId();
    const chat = new mongoose.Types.ObjectId();
    await db().collection('portfolios').insertOne({ _id: pf, userId: owner, name: 'Private plan', kind: 'optimized', amount: 1000, cash: 1000, holdings: [], createdAt: at, updatedAt: at });
    await db().collection('assistantchats').insertOne({ _id: chat, userId: owner, title: 'Private talk', messages: [], createdAt: at, updatedAt: at });
    for (const [method, path] of [['get', `/portfolios/${pf}`], ['delete', `/portfolios/${pf}`], ['get', `/assistant/chats/${chat}`], ['delete', `/assistant/chats/${chat}`]]) {
      const res = await request(app)[method](`/api${path}`).set('Cookie', other);
      expect([path, res.status]).toEqual([path, 404]);
      expect(JSON.stringify(res.body)).not.toMatch(/Private/);
    }
    expect(JSON.stringify((await request(app).get('/api/portfolios').set('Cookie', other)).body)).not.toMatch(/Private/);
    expect(await db().collection('portfolios').countDocuments({ _id: pf })).toBe(1);
    expect(JSON.stringify((await request(app).get('/api/portfolios').set('Cookie', mine)).body)).toMatch(/Private plan/);
    expect((await request(app).get(`/api/assistant/chats/${chat}`).set('Cookie', mine)).status).toBe(200); // the owner can, so the 404s above mean something
  });
});

describe('answers do not help an attacker', () => {
  test('security headers are set, the framework is not named, and only our own site may use the cookie', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(res.headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN' });
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    const own = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(own.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  test('a database operator in the address is plain text, never part of the search', async () => {
    const at = (path) => request(app).get(`/api/stocks${path}`).set('Cookie', cookie);
    const cookie = await signUp();
    expect((await at('?sector[$ne]=x')).body.data).toEqual((await at('')).body.data);
  });

  test('broken input gets a short message without file names or code', async () => {
    const cookie = await signUp();
    const replies = [
      await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email": '),
      await request(app).get('/api/stocks?$where=1').set('Cookie', cookie),
      await request(app).get('/api/portfolios/not-an-id').set('Cookie', cookie),
      await request(app).get('/api/nothing-here').set('Cookie', cookie),
      await request(app).post('/api/assistant/ask').set('Cookie', cookie).send({ question: 'x'.repeat(2_000_000) })];
    expect(replies.map((r) => r.status >= 400 && r.status < 500)).toEqual(replies.map(() => true));
    for (const r of replies) expect(JSON.stringify(r.body)).not.toMatch(/node_modules|\.js:|at \w+ \(|Mongo|stack/);
  });
});
