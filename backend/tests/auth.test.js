import request from 'supertest';
import { clearDB, startTestEnv, stopTestEnv } from './helpers.js';

let app;
const valid = { name: 'Asha Rao', email: 'Asha@Example.com', password: 'secret123' };

beforeAll(async () => { app = await startTestEnv(); });
afterAll(async () => { await stopTestEnv(); });
afterEach(async () => { await clearDB(); });

const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('econex_token='));

describe('POST /api/auth/register', () => {
  test('creates a user, normalises email, sets an httpOnly cookie, never returns the hash', async () => {
    const res = await request(app).post('/api/auth/register').send(valid);
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ name: 'Asha Rao', email: 'asha@example.com', role: 'user' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
    const cookie = cookieOf(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  test('rejects a duplicate email with 409', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const res = await request(app).post('/api/auth/register').send({ ...valid, email: 'asha@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  test.each([
    [{ ...valid, email: 'not-an-email' }, 'email'],
    [{ ...valid, password: 'short1' }, 'password'],
    [{ ...valid, password: 'lettersonly' }, 'password'],
    [{ ...valid, name: 'A' }, 'name'],
  ])('validates input (%#)', async (body, field) => {
    const res = await request(app).post('/api/auth/register').send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  test('rejects MongoDB operator injection', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/login + GET /me + logout', () => {
  test('full session lifecycle', async () => {
    await request(app).post('/api/auth/register').send(valid);

    const bad = await request(app).post('/api/auth/login').send({ email: valid.email, password: 'wrong999' });
    expect(bad.status).toBe(401);

    const login = await request(app).post('/api/auth/login').send({ email: valid.email, password: valid.password });
    expect(login.status).toBe(200);
    const cookie = cookieOf(login);

    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('asha@example.com');

    const out = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect(out.status).toBe(200);
    expect(cookieOf(out)).toMatch(/econex_token=;/);
  });

  test('unknown email gets the same 401 as a wrong password', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'secret123' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  test('/me without or with a tampered cookie is 401', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const res = await request(app).get('/api/auth/me').set('Cookie', 'econex_token=abc.def.ghi');
    expect(res.status).toBe(401);
  });

  test('incrementing tokenVersion invalidates existing sessions', async () => {
    const reg = await request(app).post('/api/auth/register').send(valid);
    const cookie = cookieOf(reg);
    const { User } = await import('../src/models/User.js');
    await User.updateOne({ email: 'asha@example.com' }, { $inc: { tokenVersion: 1 } });
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
  });
});
