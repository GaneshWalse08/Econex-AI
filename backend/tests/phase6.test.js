import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// Made-up companies and answers only.
let app;
let mlHttp;
let riskProfile;
let POINTS;
let clearMemoryCache;
let cookie;
let other;
const answers = { goal: 'growth', horizon: 'over10', emergencyFund: 'full', incomeStability: 'stable', savingsShare: 'small', dropReaction: 'buyMore',
  lossTolerance: '50', experience: 'experienced', esgImportance: 'high', esgFocus: 'environment', minEsg: 'average', amount: 50000,
  preferredSectors: ['Banking'], avoidedSectors: ['Power'] };
const item = (symbol) => ({ rank: 1, symbol, sector: 'Banking', score: 90, parts: [], brokenLimits: [], facts: {}, missing: [] });
const ml = { version: 'm8', methods: { hybrid: [item('AAA')], rule: [item('AAA')], content: [item('BBB')] }, universe: 3, eligible: 2, funnel: [], weights: {}, pricesAsOf: '2026-12-15', generatedAt: 'x' };

const register = async (email) => {
  const reg = await request(app).post('/api/auth/register').send({ name: 'Phase Six', email, password: 'secret123' });
  return reg.headers['set-cookie'].find((c) => c.startsWith('econex_token='));
};

beforeAll(async () => {
  app = await startTestEnv();
  ({ mlHttp } = await import('../src/integrations/mlService.client.js'));
  ({ riskProfile, POINTS } = await import('../src/services/investor.service.js'));
  ({ clearMemoryCache } = await import('../src/utils/cache.js'));
  await mongoose.connection.db.collection('companies').insertMany([
    { symbol: 'AAA', name: 'Aaa Bank', sector: 'Banking', inUniverse: true }, { symbol: 'BBB', name: 'Bbb Power', sector: 'Power', inUniverse: true }]);
  await mongoose.connection.db.collection('newsarticles').insertMany([
    { symbol: 'AAA', relation: 'about', seenAt: new Date(), sentiment: 'negative' },
    { symbol: 'AAA', relation: 'mentioned', seenAt: new Date() },
    { symbol: 'AAA', relation: 'about', seenAt: new Date(Date.now() - 60 * 864e5), sentiment: 'negative' }]);
  cookie = await register('p6@example.com');
  other = await register('p6b@example.com');
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => { jest.restoreAllMocks(); clearMemoryCache(); });

describe('risk level', () => {
  test('each part adds up to at most 100', () => {
    for (const part of Object.values(POINTS)) expect(Object.values(part).reduce((n, o) => n + Math.max(...Object.values(o)), 0)).toBe(100);
  });

  test('the lower of capacity and willingness decides', () => {
    expect(riskProfile(answers)).toMatchObject({ level: 'adventurous', score: 100, decidedBy: 'both' });
    expect(riskProfile({ ...answers, emergencyFund: 'none', incomeStability: 'uncertain', savingsShare: 'most' })).toMatchObject({ level: 'balanced', score: 40, decidedBy: 'capacity' });
    expect(riskProfile({ ...answers, dropReaction: 'sellAll', lossTolerance: '10' })).toMatchObject({ level: 'cautious', score: 15, decidedBy: 'willingness' });
  });

  test('money needed within 3 years is always cautious', () => {
    expect(riskProfile({ ...answers, horizon: 'under3' })).toMatchObject({ level: 'cautious', decidedBy: 'horizon' });
  });
});

describe('investor profile API', () => {
  test('needs a login, starts empty, saves, updates, and is private to the user', async () => {
    expect((await request(app).get('/api/investor/profile')).status).toBe(401);
    const empty = await request(app).get('/api/investor/profile').set('Cookie', cookie);
    expect(empty.body.data).toEqual({ profile: null, risk: null, sectors: ['Banking', 'Power'] });
    const saved = await request(app).put('/api/investor/profile').set('Cookie', cookie).send(answers);
    expect(saved.status).toBe(200);
    expect(saved.body.data.profile).toEqual(answers);
    expect(saved.body.data.profile.userId).toBeUndefined();
    await request(app).put('/api/investor/profile').set('Cookie', cookie).send({ ...answers, goal: 'income' });
    expect((await request(app).get('/api/investor/profile').set('Cookie', cookie)).body.data.profile.goal).toBe('income');
    expect(await mongoose.connection.db.collection('investorprofiles').countDocuments()).toBe(1);
    expect((await request(app).get('/api/investor/profile').set('Cookie', other)).body.data.profile).toBeNull();
  });

  test.each([
    ['unknown option', { goal: 'get-rich' }], ['missing answer', { horizon: undefined }], ['sector in both lists', { avoidedSectors: ['Banking'] }],
    ['unknown sector', { preferredSectors: ['Casinos'] }], ['amount too small', { amount: 5 }],
  ])('rejects %s', async (_n, change) => {
    expect((await request(app).put('/api/investor/profile').set('Cookie', cookie).send({ ...answers, ...change })).status).toBe(400);
  });
});

describe('recommendations API', () => {
  test('asks for a profile first and never calls the engine without one', async () => {
    const spy = jest.spyOn(mlHttp, 'request');
    const res = await request(app).get('/api/recommendations').set('Cookie', other);
    expect([res.status, res.body.data, res.body.meta.needsProfile]).toEqual([200, null, true]);
    expect(spy).not.toHaveBeenCalled();
  });

  test('sends only the answers that matter, adds names and recent news, caches, and follows a changed profile', async () => {
    await request(app).put('/api/investor/profile').set('Cookie', cookie).send(answers);
    const spy = jest.spyOn(mlHttp, 'request').mockResolvedValue({ data: ml });
    const get = () => request(app).get('/api/recommendations').set('Cookie', cookie);
    const res = await get();
    expect(spy.mock.calls[0][0].data.profile).toEqual({ goal: 'growth', risk: 'adventurous', esgImportance: 'high', esgFocus: 'environment', minEsg: 'average',
      preferredSectors: ['Banking'], avoidedSectors: ['Power'], amount: 50000 });
    expect(res.body.data.methods.hybrid[0]).toMatchObject({ symbol: 'AAA', name: 'Aaa Bank', news: { total: 1, positive: 0, negative: 1 } });
    expect(res.body.data.methods.content[0].news).toBeNull();
    await get();
    expect(spy).toHaveBeenCalledTimes(1);
    await request(app).put('/api/investor/profile').set('Cookie', cookie).send({ ...answers, goal: 'income' });
    await get();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  test('engine down gives a clear error, not an empty list', async () => {
    expect((await request(app).get('/api/recommendations').set('Cookie', cookie)).status).toBe(503);
  });

  test('evaluation: says when untested, then returns methods in a fixed order', async () => {
    expect((await request(app).get('/api/recommendations/evaluation').set('Cookie', cookie)).body.meta.tested).toBe(false);
    clearMemoryCache();
    await mongoose.connection.db.collection('modelevaluations').insertMany(['largest', 'content', 'hybrid'].map((model) => ({ module: 'M8', model, modelLabel: model, results: { fit: 1 },
      data: {}, notes: [], pastData: model === 'hybrid' ? { quarters: 13 } : null, trainedAt: new Date() })));
    const { data } = (await request(app).get('/api/recommendations/evaluation').set('Cookie', cookie)).body;
    expect(data.methods.map((m) => m.model)).toEqual(['hybrid', 'content', 'largest']);
    expect(data.pastData.quarters).toBe(13);
  });
});
