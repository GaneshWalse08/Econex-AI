import { readFile } from 'node:fs/promises';
import { jest } from '@jest/globals';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

let mongoose;
beforeAll(async () => { await startTestEnv(); mongoose = (await import('mongoose')).default; });
afterAll(stopTestEnv);

const config = async () => JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8'));

describe('the public website (src/online.js)', () => {
  test('answers through the same app, with a connected database', async () => {
    const { default: app } = await import('../src/online.js');
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/nothing-here')).status).toBe(404);
  });

  test('a database that cannot be reached gives a plain message, not a stack trace', async () => {
    const { default: app } = await import('../src/online.js');
    const uri = mongoose.connection.client.s.url;
    await mongoose.disconnect();
    const connect = jest.spyOn(mongoose, 'connect').mockRejectedValue(new Error('mongodb+srv://user:secret@host failed'));
    const res = await request(app).get('/api/health');
    connect.mockRestore();
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toMatch(/secret|mongodb/);
    await mongoose.connect(uri); // and once it is back, the next visitor gets an answer
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  test('no timers or queues run there, and settings made by hand win', async () => {
    const before = { ...process.env };
    process.env.ML_SERVICE_TIMEOUT_MS = '1234';
    delete process.env.JOBS_ENABLED;
    await import('../src/config/onlineDefaults.js?again');
    expect(process.env.JOBS_ENABLED).toBe('false');
    expect(process.env.ML_SERVICE_TIMEOUT_MS).toBe('1234');
    process.env = before;
  });
});

describe('vercel.json', () => {
  test('only the website and /api are public; the Python service is reachable for the backend alone', async () => {
    const c = await config();
    expect(c.rewrites.map((r) => r.destination.service)).toEqual(['api', 'web']);
    expect(c.services.api.bindings).toEqual([expect.objectContaining({ service: 'ml', env: 'ML_SERVICE_URL' })]);
  });

  test('holds no secret', async () => {
    expect(JSON.stringify(await config())).not.toMatch(/mongodb(\+srv)?:|SECRET|API_KEY/);
  });
});

describe('news on the public website', () => {
  test('GDELT runs are reported when no other provider is used', async () => {
    const { getFeed, getOverview } = await import('../src/services/news.service.js');
    const at = new Date(Date.now() - 3600e3);
    await mongoose.connection.collection('newsruns').insertOne({ kind: 'gdelt', provider: 'gdelt', status: 'completed', startedAt: at });
    expect((await getFeed({})).data.lastRuns).toEqual({ india: null, world: null, gdelt: at });
    expect((await getOverview()).data.collection).toMatchObject({ provider: 'The GDELT Project', live: true, caughtUp: true, lastSuccessAt: at });
  });
});
