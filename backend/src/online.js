import './config/onlineDefaults.js';
import express from 'express';
import { createApp } from './app.js';
import { connectDB, dbStatus } from './config/db.js';
import { env } from './config/env.js';

/**
 * Entry point of the public website (Vercel, see vercel.json). The server starts when a visitor comes and stops when nobody
 * does, so there are no timers, no Redis and no live socket here: each request only makes sure the database is connected.
 * On a computer of your own, src/server.js is used instead.
 */
let connecting = null;
const connected = () => {
  if (dbStatus() === 'connected') return Promise.resolve();
  connecting ??= connectDB(env.MONGODB_URI, { dnsServers: env.DNS_SERVERS, maxPoolSize: env.MONGO_POOL }).finally(() => { connecting = null; });
  return connecting;
};

const app = express();
app.disable('x-powered-by');
app.use(async (_req, res, next) => {
  try {
    await connected();
    next();
  } catch {
    res.status(503).json({ success: false, error: { code: 'DATABASE_UNAVAILABLE', message: 'The database cannot be reached right now. Please try again in a minute.' } });
  }
});
app.use(createApp());

export default app;
