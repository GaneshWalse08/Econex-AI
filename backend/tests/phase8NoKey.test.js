import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

// A fresh installation has no AI key: the assistant must still work, and say so.
delete process.env.GEMINI_API_KEY;
process.env.GROQ_API_KEY = ''; // an empty line in .env counts as "not set"

let app;
let cookie;
beforeAll(async () => {
  app = await startTestEnv();
  await mongoose.connection.db.collection('companies').insertOne({ symbol: 'AAA', name: 'Aaa Bank Limited', sector: 'Banking', inUniverse: true });
  cookie = (await request(app).post('/api/auth/register').send({ name: 'No Key', email: 'nokey@example.com', password: 'secret123' })).headers['set-cookie'].find((c) => c.startsWith('econex_token='));
});
afterAll(async () => { await stopTestEnv(); });

test('without a key ECONEX answers by itself and calls no AI', async () => {
  const { aiHttp } = await import('../src/assistant/providers.js');
  const spy = jest.spyOn(aiHttp, 'post');
  const res = await request(app).post('/api/assistant/ask').set('Cookie', cookie).send({ question: 'What does P/E ratio mean?' });
  expect(res.body.data.message.answer).toMatchObject({ mode: 'builtin', why: 'no_key' });
  expect(res.body.data.message.answer.text).toMatch(/P\/E.*\[1\]/);
  const missing = (await request(app).post('/api/assistant/ask').set('Cookie', cookie).send({ question: 'ESG score of Aaa Bank' })).body.data.message.answer;
  expect(missing.sources[0]).toMatchObject({ gap: true });
  expect(missing.text).toContain('no ESG score for Aaa Bank');
  expect((await request(app).get('/api/assistant/status').set('Cookie', cookie)).body.data).toMatchObject({ aiOn: false, personalAi: false });
  expect(spy).not.toHaveBeenCalled();
});
