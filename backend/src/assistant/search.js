import { readFile } from 'node:fs/promises';
import { ReportPassage } from '../models/assistant.models.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

/**
 * Evidence search. Runs inside Node, so no Python service and no vector database are needed:
 *   meaning   all-MiniLM-L6-v2 (Apache-2.0), 8-bit, about 23 MB on disk and 85 MB of memory
 *   keywords  BM25, worth up to 0.1 on top of the cosine similarity, and the only signal if the model cannot load
 * Passage vectors are stored with the passages (ml-service/src/ml/greenwashing/publish.py).
 */
const MODEL = 'Xenova/all-MiniLM-L6-v2';
const DIM = 384;
const KEYWORD_WEIGHT = 0.1;
export const MIN_SIMILARITY = 0.3; // below this a passage is not about the question…
const MIN_WITH_KEYWORDS = 0.15; // …unless it also holds most of the question's own words
export const KNOWLEDGE_MATCH = 0.45; // an explanation must match this well when its name is not in the question
const STOP = new Set(('a an the and or of to in on for by with at from as is are was were be been this that these those it its their our we us your you they them has have had do does did what which who how why when '
  + 'any all such into other than about over under per also not no can may will would should shall entity company companies tell me give show say says said report reports').split(' '));
const stem = (w) => (w.length > 4 ? w.replace(/ies$/, 'y').replace(/(ing|ed|es|s)$/, '') : w);
export const tokens = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

let model;
/** Loads the model once. A failure is remembered for 10 minutes, then tried again. */
export function loadModel() {
  if (env.ASSISTANT_EMBEDDINGS === 'off') return Promise.resolve(null);
  model ??= (async () => {
    const t = await import('@huggingface/transformers');
    t.env.cacheDir = env.MODEL_CACHE_DIR ?? new URL('../../.cache/models/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/%20/g, ' ');
    return t.pipeline('feature-extraction', MODEL, { dtype: 'q8' });
  })().catch((err) => {
    logger.warn('Search model not available, using keyword search', { message: err.message });
    setTimeout(() => { model = undefined; }, 10 * 60 * 1000).unref();
    return null;
  });
  return model;
}

/** Unit vector of a text, or null when the model is not available. */
export async function embed(text) {
  const m = await loadModel();
  return m ? (await m(text, { pooling: 'mean', normalize: true })).data : null;
}

export function bm25(docs, query) {
  const D = docs.map(tokens);
  const avg = D.reduce((n, d) => n + d.length, 0) / (D.length || 1) || 1;
  const df = new Map();
  for (const d of D) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const q = [...new Set(tokens(query))];
  return D.map((d) => q.reduce((s, w) => {
    const tf = d.filter((x) => x === w).length;
    return tf ? s + Math.log(1 + (D.length - df.get(w) + 0.5) / (df.get(w) + 0.5)) * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (d.length / avg))) : s;
  }, 0));
}

const dot = (q, bytes, at = 0) => { let s = 0; for (let i = 0; i < DIM; i += 1) s += q[i] * bytes[at + i]; return s / 127; };
const asBytes = (b) => { const u = b?.buffer instanceof ArrayBuffer ? b : b?.buffer ?? b; return new Int8Array(u.buffer, u.byteOffset, u.length ?? u.byteLength); };

/** Ranks {text, vec} rows for a question. `score` is the similarity (null with keywords only). */
export function rank(rows, query, q) {
  const kw = bm25(rows.map((r) => r.text), query);
  const top = Math.max(...kw, 0) || 1;
  return rows.map((r, i) => {
    const score = q ? dot(q, asBytes(r.vec)) : null;
    return { ...r, score, words: kw[i] / top, order: q ? score + KEYWORD_WEIGHT * (kw[i] / top) : kw[i] };
  }).filter((r) => (q ? r.score >= MIN_SIMILARITY || (r.words >= 0.6 && r.score >= MIN_WITH_KEYWORDS) : r.order > 0)).sort((a, b) => b.order - a.order);
}

/** The best passages of one company's BRSR report. */
export async function searchReport(symbol, query, k = 5) {
  const [rows, q] = await Promise.all([ReportPassage.find({ symbol }).lean(), embed(query)]);
  return { found: rows.length > 0, fiscalYear: rows[0]?.fiscalYear ?? null, hits: rank(rows, query, q).slice(0, k).map(({ vec, words, ...r }) => r) };
}

let index;
/** All vectors in one array (about 7 MB), loaded on first use. */
async function allVectors() {
  index ??= (async () => {
    const ids = [];
    const symbols = [];
    const n = await ReportPassage.countDocuments({});
    const data = new Int8Array(n * DIM);
    for await (const d of ReportPassage.find({}, { symbol: 1, vec: 1 }).lean().cursor({ batchSize: 2000 })) {
      if (ids.length >= n) break;
      data.set(asBytes(d.vec), ids.length * DIM);
      ids.push(d._id); symbols.push(d.symbol);
    }
    return { ids, symbols, data };
  })().catch((err) => { index = undefined; throw err; });
  const built = await index;
  if (!built.ids.length) index = undefined; // nothing published yet: look again next time
  return built;
}

/**
 * Loads the model and the passage vectors in the background when someone opens the assistant page, so the first question
 * does not wait for them, and a small free server spends the memory only if the assistant is used.
 */
export function warmUp() {
  if (env.ASSISTANT_EMBEDDINGS === 'off') return;
  loadModel().then((m) => m && allVectors()).catch((err) => logger.warn('Report search not ready yet', { message: err.message }));
}

/** The best passage of each of the `k` best-matching companies, over every report. Needs the model. */
export async function searchAllReports(query, k = 6, allowed = null) {
  const q = await embed(query);
  if (!q) return { available: false, hits: [] };
  const { ids, symbols, data } = await allVectors();
  const best = new Map();
  for (let i = 0; i < ids.length; i += 1) {
    if (allowed && !allowed.has(symbols[i])) continue;
    const s = dot(q, data, i * DIM);
    if (s >= MIN_SIMILARITY && s > (best.get(symbols[i])?.score ?? 0)) best.set(symbols[i], { id: ids[i], score: s });
  }
  const top = [...best.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, k);
  const docs = await ReportPassage.find({ _id: { $in: top.map(([, t]) => t.id) } }, { vec: 0 }).lean();
  return { available: true, companies: new Set(symbols).size, hits: top.map(([, t]) => ({ ...docs.find((d) => d._id === t.id), score: t.score })) };
}

let knowledge;
async function knowledgeBase() {
  knowledge ??= readFile(new URL('./knowledge.json', import.meta.url), 'utf8').then((s) => JSON.parse(s).map((r) => ({ ...r, vec: new Int8Array(Uint8Array.from(Buffer.from(r.vec, 'base64')).buffer) })));
  return knowledge;
}
let examples;
/** The example question closest in meaning: {tool, score}. Company names are already replaced by "the company". */
export async function nearestExample(phrased) {
  examples ??= readFile(new URL('./examples.json', import.meta.url), 'utf8').then((s) => JSON.parse(s).map((r) => ({ ...r, vec: new Int8Array(Uint8Array.from(Buffer.from(r.vec, 'base64')).buffer) })));
  const [rows, q] = await Promise.all([examples, embed(phrased)]);
  if (!q) return null;
  return rows.reduce((best, r) => { const score = dot(q, r.vec); return score > (best?.score ?? 0) ? { text: r.text, tool: r.tool, score } : best; }, null);
}

const norm = (s) => ` ${s.toLowerCase().replace(/[^a-z0-9/&-]+/g, ' ').trim()} `;

/** ECONEX's own explanations. A term named in the question always comes first (the longest name wins). */
export async function searchKnowledge(query, k = 3) {
  const rows = await knowledgeBase();
  const text = norm(query);
  const named = rows.map((r) => ({ r, len: Math.max(0, ...[r.title, ...r.aliases].map((t) => norm(t)).filter((t) => text.includes(t)).map((t) => t.length)) }))
    .filter((x) => x.len > 3 && !x.r.key.startsWith('card:')).sort((a, b) => b.len - a.len);
  const q = await embed(query);
  const ranked = rank(rows.map((r) => ({ ...r, text: `${r.title}. ${r.text}`, body: r.text })), query, q);
  const first = named.slice(0, 2).map(({ r }) => ({ key: r.key, title: r.title, text: r.text, page: r.page, score: 1, named: true }));
  const rest = ranked.filter((r) => !first.some((f) => f.key === r.key)).map((r) => ({ key: r.key, title: r.title, text: r.body, page: r.page, score: r.score ?? 0.35, named: false }));
  return [...first, ...rest].slice(0, k);
}
