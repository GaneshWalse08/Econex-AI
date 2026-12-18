import { MongoMemoryServer } from 'mongodb-memory-server';

// Env must be set BEFORE app modules are imported (config/env.js validates at import time).
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.ML_SERVICE_API_KEY = 'test-internal-key-1234';
process.env.ASSISTANT_EMBEDDINGS = 'off'; // the search model is tested by npm run assistant:eval
process.env.ML_SERVICE_URL = 'http://127.0.0.1:65530'; // nothing listens here unless mocked

let mongo;

export async function startTestEnv() {
  mongo = await MongoMemoryServer.create();
  const { connectDB } = await import('../src/config/db.js');
  await connectDB(mongo.getUri());
  const { createApp } = await import('../src/app.js');
  return createApp();
}

export async function stopTestEnv() {
  const { disconnectDB } = await import('../src/config/db.js');
  await disconnectDB();
  if (mongo) await mongo.stop();
}

export async function clearDB() {
  const mongoose = (await import('mongoose')).default;
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}
