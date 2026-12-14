/* Drop cached API responses after new data was written from the command line (scheduled jobs do
 * this themselves):  npm run cache:clear -- esg:     (prefixes: esg:, market:, stock:, stocks:, m4:, m5:) */
import { connectRedis, getRedis } from '../src/config/redis.js';
import { delByPrefix } from '../src/utils/cache.js';

const prefixes = process.argv.slice(2);
if (!prefixes.length || prefixes.some((p) => !/^[a-z0-9]+:$/.test(p))) {
  console.error('Usage: npm run cache:clear -- <prefix:> [...]   e.g. esg:');
  process.exit(1);
}
await connectRedis();
if (!getRedis()) {
  console.log('Redis not reachable: the API uses its in-memory cache, which a restart clears.');
  process.exit(0);
}
for (const p of prefixes) await delByPrefix(p); // eslint-disable-line no-await-in-loop
console.log(`✔ cleared ${prefixes.join(', ')}`);
getRedis().disconnect();
