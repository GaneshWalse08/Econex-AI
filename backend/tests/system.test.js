import { jest } from '@jest/globals';
import request from 'supertest';
import { startTestEnv, stopTestEnv } from './helpers.js';

let app;
let mlHttp;

beforeAll(async () => {
  app = await startTestEnv();
  ({ mlHttp } = await import('../src/integrations/mlService.client.js'));
});
afterAll(async () => { await stopTestEnv(); });
afterEach(() => jest.restoreAllMocks());

describe('GET /api/health', () => {
  test('reports ML service as down when unreachable (degraded, not crashed)', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('degraded');
    expect(res.body.data.services.mongodb.status).toBe('up');
    expect(res.body.data.services.mlService.status).toBe('down');
  });

  test('reports ok when the ML service answers, and sends the internal key', async () => {
    const spy = jest.spyOn(mlHttp, 'request').mockResolvedValue({ data: { status: 'ok', version: '0.1.0' } });
    const res = await request(app).get('/api/health');
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.services.mlService).toMatchObject({ status: 'up', version: '0.1.0' });
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ url: '/ml/health' }));
    expect(mlHttp.defaults.headers['X-Internal-Key']).toBe('test-internal-key-1234');
  });
});

describe('misc', () => {
  test('unknown route returns 404 envelope', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });

  test('malformed JSON returns 400', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });

  test('model status requires authentication', async () => {
    expect((await request(app).get('/api/system/models')).status).toBe(401);
  });
});
