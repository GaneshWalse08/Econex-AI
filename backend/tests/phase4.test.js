import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// Test fixtures only (synthetic values), shaped like the documents ml-service/src/ml writes.
let app;
let mlHttp;
let cookie;
let clearMemoryCache;
const trainedAt = new Date('2026-12-13T10:00:00Z');
const m = (mae) => ({ mae: { mean: mae, std: 0.1 }, r2: { mean: 0.1, std: 0 } });
const evalDoc = (target, model, extra = {}) => ({
  module: 'M4', task: 'esg_prediction', target, targetLabel: target, targetKind: target === 'energy' ? 'log_amount' : 'score',
  unit: 'GJ', model, modelLabel: model, isBaseline: model.endsWith('_median'), version: 'esgpred-v1.1', n: 100,
  metrics: m(1), trainedAt, ...extra,
});

beforeAll(async () => {
  app = await startTestEnv();
  ({ mlHttp } = await import('../src/integrations/mlService.client.js'));
  ({ clearMemoryCache } = await import('../src/utils/cache.js'));
  const db = mongoose.connection.db;
  await db.collection('companies').insertMany([
    { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'Information Technology', inUniverse: true },
    { symbol: 'NEWCO', name: 'New Co', sector: 'Power', inUniverse: true },
  ]);
  await db.collection('modelevaluations').insertMany([
    evalDoc('esgScore', 'xgboost', { bestLearned: true }),
    evalDoc('esgScore', 'overall_median', { usedForEstimates: true }),
    evalDoc('energy', 'sector_median'),
    evalDoc('energy', 'linear', { bestLearned: true, usedForEstimates: true, beatsBaselines: true }),
    { module: 'M5', task: 'claim_detection', taskLabel: 'Environmental-claim detection', target: 'claim_detection', model: 'svm',
      modelLabel: 'Linear SVM', selected: false, results: { test: { f1: 0.7 } }, trainedAt },
    { module: 'M5', task: 'claim_detection', taskLabel: 'Environmental-claim detection', target: 'claim_detection', model: 'distilbert',
      modelLabel: 'DistilBERT', selected: true, results: { test: { f1: { mean: 0.85, std: 0.01 } } }, trainedAt },
  ]);
  await db.collection('esgpredictions').insertMany([
    { symbol: 'NEWCO', sector: 'Power', hasFiling: false, isLatest: true, version: 'esgpred-v1.1', intervalLevel: 0.8,
      predictions: { energy: { kind: 'estimate', predicted: 1000, low: 300, high: 3000 },
        esgScore: { kind: 'not_estimated', reason: 'not predictable' } } },
    { symbol: 'TCS', sector: 'Information Technology', hasFiling: true, isLatest: true, version: 'esgpred-v1.1',
      predictions: { energy: { kind: 'out_of_fold_check', predicted: 900, actual: 1000 } } },
  ]);
  await db.collection('greenwashinganalyses').insertOne({
    symbol: 'TCS', fiscalYear: 'FY26', version: 'gw-v1.0', computedAt: trainedAt,
    summary: { claims: 3, toReview: 1, checks: { not_supported: 1 } },
    claims: [{ text: 'We reduced emissions.', priority: 3, checks: [{ verdict: 'not_supported' }] }],
  });
  const reg = await request(app).post('/api/auth/register').send({ name: 'Phase Four', email: 'p4@example.com', password: 'secret123' });
  cookie = reg.headers['set-cookie'].find((c) => c.startsWith('econex_token='));
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => { jest.restoreAllMocks(); clearMemoryCache(); });

describe('Module 4: ESG prediction', () => {
  test('requires authentication', async () => {
    expect((await request(app).get('/api/esg/prediction')).status).toBe(401);
  });

  test('overview: targets in fixed order, baselines first, used model and predictability', async () => {
    const res = await request(app).get('/api/esg/prediction').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const [energy, score] = res.body.data.targets;
    expect(energy.target).toBe('energy');
    expect(energy.models.map((x) => x.model)).toEqual(['sector_median', 'linear']);
    expect(energy).toMatchObject({ used: 'linear', predictable: true });
    expect(score).toMatchObject({ target: 'esgScore', used: 'overall_median', predictable: false });
  });

  test('estimates: only real estimates, with the reasons for figures not estimated; out-of-fold checks separate', async () => {
    const res = await request(app).get('/api/esg/prediction/estimates').set('Cookie', cookie);
    expect(res.body.data.rows).toHaveLength(1);
    expect(res.body.data.rows[0]).toMatchObject({ symbol: 'NEWCO', name: 'New Co', hasFiling: false });
    expect(Object.keys(res.body.data.rows[0].estimates)).toEqual(['energy']);
    expect(res.body.data.rows[0].notEstimated.esgScore).toBe('not predictable');
    expect(res.body.data.checks.energy).toEqual([{ symbol: 'TCS', sector: 'Information Technology', predicted: 900, actual: 1000 }]);
  });

  test('company prediction and 404', async () => {
    expect((await request(app).get('/api/esg/prediction/company/NEWCO').set('Cookie', cookie)).body.data.name).toBe('New Co');
    expect((await request(app).get('/api/esg/prediction/company/NOPE').set('Cookie', cookie)).status).toBe(404);
  });
});

describe('Module 5: greenwashing', () => {
  test('overview: task comparison and companies ordered by claims the data does not support', async () => {
    const res = await request(app).get('/api/greenwashing').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.tasks[0].task).toBe('claim_detection');
    expect(res.body.data.tasks[0].models.map((x) => x.model)).toEqual(['svm', 'distilbert']);
    expect(res.body.data.companies[0]).toMatchObject({ symbol: 'TCS', name: 'Tata Consultancy Services', toReview: 1 });
  });

  test('company analysis and 404', async () => {
    const res = await request(app).get('/api/greenwashing/company/TCS').set('Cookie', cookie);
    expect(res.body.data.claims[0].checks[0].verdict).toBe('not_supported');
    expect((await request(app).get('/api/greenwashing/company/NEWCO').set('Cookie', cookie)).status).toBe(404);
  });

  test('check: validates input and forwards to the ML service', async () => {
    const bad = await request(app).post('/api/greenwashing/check').set('Cookie', cookie).send({ text: 'short' });
    expect(bad.status).toBe(400);
    const spy = jest.spyOn(mlHttp, 'request').mockResolvedValueOnce({ data: { sentences: [{ text: 'x', claimProb: 0.9 }] } });
    const res = await request(app).post('/api/greenwashing/check').set('Cookie', cookie)
      .send({ text: 'We will be net zero by 2040.', symbol: 'tcs' });
    expect(res.status).toBe(200);
    expect(res.body.data.sentences[0].claimProb).toBe(0.9);
    expect(spy.mock.calls[0][0]).toMatchObject({ method: 'post', url: '/ml/greenwashing/check',
      data: { text: 'We will be net zero by 2040.', symbol: 'TCS' } });
  });

  test('check: ML service down gives 503', async () => {
    jest.spyOn(mlHttp, 'request').mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const res = await request(app).post('/api/greenwashing/check').set('Cookie', cookie).send({ text: 'We are a green company.' });
    expect(res.status).toBe(503);
  });
});
