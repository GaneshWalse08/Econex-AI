/**
 * Builds src/assistant/knowledge.json: the plain-language explanations the assistant can quote.
 * They come from the help texts of the website and the ESG method file, so every explanation has ONE source.
 * Run again after changing a help text:   npm run assistant:knowledge
 */
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { entries } from './knowledgeEntries.mjs';

const root = new URL('../../', import.meta.url);
const load = (p) => import(new URL(p, root).href);
const [{ GLOSSARY }, { EXPLAINERS, MODULE_ABOUT }] = await Promise.all([load('frontend/src/content/glossary.js'), load('frontend/src/content/explainers.js')]);
const method = JSON.parse(await readFile(new URL('ml-service/config/esg_methodology.json', root), 'utf8'));
const { embed } = await import('../src/assistant/search.js');

const pack = (v) => Buffer.from(Int8Array.from(v, (x) => Math.round(x * 127)).buffer).toString('base64');
const rows = entries({ GLOSSARY, EXPLAINERS, MODULE_ABOUT, method });
for (const r of rows) {
  // eslint-disable-next-line no-await-in-loop
  const v = await embed(`${r.title}. ${r.text}`);
  if (!v) throw new Error('The search model could not be loaded');
  r.vec = pack(v);
}
await writeFile(new URL('../src/assistant/knowledge.json', import.meta.url), `${JSON.stringify(rows, null, 1)}\n`);
// Example questions: each one shows which data a question of that meaning needs.
const { connectDB } = await import('../src/config/db.js');
const { env } = await import('../src/config/env.js');
const { Company } = await import('../src/models/market.models.js');
const { buildAliases, findCompanies } = await import('../src/assistant/entities.js');
const { DEV, FINAL, FRESH, HELD_OUT } = await import('./assistantQuestions.mjs');
await connectDB(env.MONGODB_URI, { dnsServers: env.DNS_SERVERS });
const aliases = buildAliases(await Company.find({ inUniverse: true }, { symbol: 1, name: 1 }).lean());
const examples = [];
for (const [question, tools] of [...DEV, ...HELD_OUT, ...FRESH, ...FINAL]) {
  const text = findCompanies(question, aliases).phrased;
  // eslint-disable-next-line no-await-in-loop
  examples.push({ text, tool: tools.split(/[|+]/)[0], vec: pack(await embed(text)) });
}
await writeFile(new URL('../src/assistant/examples.json', import.meta.url), `${JSON.stringify(examples, null, 1)}\n`);
console.log(`${examples.length} example questions written`);
console.log(`${rows.length} explanations written (${pathToFileURL('src/assistant/knowledge.json').pathname.split('/').pop()})`);
process.exit(0);
