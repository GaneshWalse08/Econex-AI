import { createHash } from 'node:crypto';
import { builtInAnswer, buildMessages, followUps, withDates } from '../assistant/compose.js';
import { buildAliases, findCompanies, norm } from '../assistant/entities.js';
import { checkAnswer } from '../assistant/guard.js';
import { PERSONAL, PLANNER_PROMPT, planByExample, planByRules, planFromAi } from '../assistant/planner.js';
import { ask as askAi, configured, status as providerStatus, take, today } from '../assistant/providers.js';
import { KNOWLEDGE_MATCH, nearestExample, searchKnowledge, warmUp } from '../assistant/search.js';
import { runTools } from '../assistant/tools.js';
import { env } from '../config/env.js';
import { AssistantChat, CHAT_MAX, MESSAGES_MAX } from '../models/assistant.models.js';
import { Company } from '../models/market.models.js';
import { ModelEvaluation } from '../models/ml.models.js';
import { ApiError } from '../utils/ApiError.js';
import { cacheGet, cacheSet, getOrSet } from '../utils/cache.js';
import { logger } from '../utils/logger.js';

/**
 * Module 10: research assistant.
 *   question → plan (rules, or AI when the rules are unsure) → ECONEX data → answer written by an AI → checked → shown
 * If no AI may be used or its answer fails the check, ECONEX writes the answer itself from the same data.
 * The AI never calculates, never sees an account detail and cannot change anything.
 */
const HELP = 'I answer questions from ECONEX data and show where each answer comes from. You can ask about a company (“What is the ESG score of TCS?”), compare companies (“HDFC Bank vs ICICI Bank”), '
  + 'look for companies (“Which companies have the lowest debt?”), ask what a word means (“What is P/E?”), or ask about your own portfolio and watchlist.';
const OUTSIDE = 'I can only help with what ECONEX covers: companies listed in India, their ESG, finances and news, the meaning of investing words, and your own ECONEX portfolio. Try one of the questions below.';
export const EXAMPLES = ['What is the ESG score of Infosys, and why?', 'Compare HDFC Bank and ICICI Bank', 'What does Tata Steel say about waste?', 'Which companies have the lowest debt?', 'What does P/E mean?', 'How is my portfolio doing?'];

/** Removes things that identify a person before a question is stored or sent anywhere. */
export function redact(text) {
  let found = false;
  const swap = (rx, to) => (t) => t.replace(rx, () => { found = true; return to; });
  const out = [swap(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]'), swap(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '[PAN]'), swap(/\b(?:\d[ -]?){13,19}\b/g, '[card number]'), swap(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, '[ID number]'),
    swap(/(?:\+91[ -]?|\b0)?\b[6-9]\d{4}[ -]?\d{5}\b/g, '[phone number]')].reduce((t, f) => f(t), text);
  return { text: out, redacted: found };
}

const companies = () => getOrSet('m10:companies', 3600, () => Company.find({ inUniverse: true }, { _id: 0, symbol: 1, name: 1 }).lean());
let aliasCache = { key: null, aliases: [] };
async function aliasList() {
  const rows = await companies();
  const key = rows.map((r) => r.symbol).join();
  if (aliasCache.key !== key) aliasCache = { key, aliases: buildAliases(rows) };
  return { aliases: aliasCache.aliases, names: Object.fromEntries(rows.map((r) => [r.symbol, (r.name ?? r.symbol).replace(/\s+(Limited|Ltd\.?)$/i, '')])) };
}

/** A definition question is only answered when ECONEX really explains that word; otherwise the plan is "unknown". */
export async function settle(plan, question, aliases) {
  let out = plan;
  if (plan.unsure) {
    const [best] = await searchKnowledge(plan.calls[0].args.query, 1);
    if (best && (best.named || best.score >= KNOWLEDGE_MATCH)) return { ...plan, unsure: false };
    out = { ...plan, unsure: false, kind: 'unknown', calls: [] };
  }
  if (out.kind !== 'unknown' && !out.general) return out;
  const close = planByExample(await nearestExample(findCompanies(question, aliases).phrased), out, question, aliases);
  if (close?.calls[0].tool === 'explain') return out.general ? out : settleDefinition(close, out);
  return close ?? out;
}
async function settleDefinition(close, otherwise) {
  const [best] = await searchKnowledge(close.calls[0].args.query, 1);
  return best && (best.named || best.score >= KNOWLEDGE_MATCH) ? close : otherwise;
}

async function makePlan(question, previous, aliases, mayUseAi) {
  const plan = await settle(planByRules(question, { aliases, previous }), question, aliases);
  if (plan.kind !== 'unknown' || !mayUseAi) return plan;
  const reply = await askAi([{ role: 'system', content: PLANNER_PROMPT }, { role: 'user', content: `<question>${question.replace(/[<>]/g, ' ')}</question>` }], { json: true, maxTokens: 700 });
  return (reply.text && planFromAi(reply.text, { aliases, question })) || plan;
}

const fixed = (text, extra = {}) => ({ text, mode: 'fixed', provider: null, why: null, sources: [], suggestions: EXAMPLES.slice(0, 4), notes: [], personal: false, companies: [], ...extra });

// One try can take about 45 s (three models, 12 s each, and a short wait) and the page waits 110 s, so a late second try is skipped.
const RETRY_WITHIN_MS = 45_000;

/** Writes the answer: AI first, checked, one second try, else ECONEX's own words. */
async function write({ question, sources, plan, personal, previousQuestion, aiAllowed, started }) {
  const own = (why) => ({ text: builtInAnswer({ question, sources, plan }), mode: 'builtin', provider: null, why });
  if (!aiAllowed.ok) return own(aiAllowed.why);
  if (sources.every((s) => s.gap)) return own(null); // nothing to explain: the gap is the answer
  const key = personal || previousQuestion ? null : `m10:answer:${createHash('sha256').update(JSON.stringify([norm(question), sources.map(({ links, table, ...s }) => s)])).digest('hex').slice(0, 32)}`;
  const cached = key && await cacheGet(key);
  if (cached) return cached;
  let problems = null;
  let why = 'check';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt && Date.now() - started > RETRY_WITHIN_MS) break;
    // eslint-disable-next-line no-await-in-loop
    const reply = await askAi(buildMessages({ question, sources, plan, previousQuestion, problems }), { personal });
    if (!reply.text) { if (!problems) why = reply.why; break; }
    const checked = checkAnswer(reply.text, sources, question);
    if (checked.ok) {
      const result = { text: checked.text, mode: 'ai', provider: reply.name, why: null, numbersChecked: checked.numbers };
      if (key) await cacheSet(key, result, 1800); // eslint-disable-line no-await-in-loop
      return result;
    }
    problems = checked.problems;
    logger.info('AI answer did not pass the check', { provider: reply.provider, attempt, problems: problems.length });
  }
  return own(why);
}

/** Answers one question. `previous` = {question, companies, personal} of the message before it. */
export async function answer({ question, userId, previous = null, aiForPersonal = false, useAi = true }) {
  const started = Date.now();
  const { aliases, names } = await aliasList();
  const plan = await makePlan(question, previous, aliases, useAi && configured() && !/\b(my|mine)\b/i.test(question));
  const symbols = plan.companies;
  if (plan.kind === 'help') return fixed(HELP);
  if (plan.kind === 'outside' || plan.kind === 'unknown') {
    const missing = plan.notCovered?.length ? `ECONEX does not cover ${plan.notCovered.join(' or ')}. ` : '';
    return fixed(`${missing}${OUTSIDE}`, { outside: true });
  }
  const { sources: raw, failed } = await runTools(plan.calls, { userId }, (tool, err) => logger.warn('Assistant tool failed', { tool, message: err.message }));
  const sources = withDates(raw);
  if (!sources.length) return fixed(failed.length ? 'ECONEX could not read the data for this question just now. Please try again in a minute.' : OUTSIDE, { failed: failed.length > 0 });
  const personal = sources.some((s) => s.personal) || plan.calls.some((c) => PERSONAL.has(c.tool));
  // "I earn …", "my father …": still a public question, but the words are private, so it may only go to the provider that does not keep them.
  const privateWords = /\b(my|mine|i am|i'm|i earn|i have|i own|i hold|i lost|i owe|i invested)\b/i.test(question);
  let aiAllowed = { ok: true };
  if (!useAi) aiAllowed = { ok: false, why: 'off' };
  else if (personal && !aiForPersonal) aiAllowed = { ok: false, why: 'personal' };
  else if (!configured(personal || privateWords)) aiAllowed = { ok: false, why: 'no_key' };
  else if (!(await take(`user:${userId}:${today()}`, env.ASSISTANT_USER_DAILY_LIMIT))) aiAllowed = { ok: false, why: 'user_limit' };
  const previousQuestion = plan.followUp && previous && !previous.personal ? previous.question : null;
  const written = await write({ question, sources, plan, personal: personal || privateWords, previousQuestion, aiAllowed, started });

  // The AI only ever saw "Portfolio A": the user's own name for it is put back here.
  const real = raw.filter((s) => s.alias);
  const back = (t) => real.reduce((x, s) => x.split(s.alias).join(`“${s.realName}”`), t);
  const notes = [];
  for (const c of plan.corrected ?? []) notes.push(`Showing results for ${names[c.symbol] ?? c.symbol}.`);
  if (plan.followUp) notes.push(`Read as a question about ${symbols.map((s) => names[s] ?? s).join(' and ')}.`);
  if (plan.notCovered?.length) notes.push(`ECONEX does not cover ${plan.notCovered.join(' or ')}.`);
  if (failed.length) notes.push('Some data could not be read just now, so this answer may be incomplete.');
  return {
    ...written, text: back(written.text), notes, personal, companies: symbols, suggestions: followUps(plan, names, question),
    sources: sources.map(({ key, alias, realName, headlines, score, personal: _p, companies: _c, ...s }) => ({ ...s, title: back(s.title), summary: back(s.summary), ...(s.table ? { table: { ...s.table, caption: back(s.table.caption ?? '') } } : {}) })),
  };
}

const shape = (c) => ({ id: String(c._id), title: c.title, messages: c.messages, updatedAt: c.updatedAt });

export async function ask(userId, { question: typed, chatId, aiForPersonal }) {
  const { text: question, redacted } = redact(typed);
  const chat = chatId ? await AssistantChat.findOne({ _id: chatId, userId }) : null;
  if (chatId && !chat) throw ApiError.notFound('Conversation not found');
  const last = chat?.messages.at(-1);
  const previous = last ? { question: last.question, companies: last.answer.companies ?? [], personal: last.answer.personal } : null;
  const result = await answer({ question, userId, previous, aiForPersonal });
  if (redacted) result.notes.unshift('Private details (such as a phone number or email) were removed from your question before it was used.');
  const message = { at: new Date(), question, answer: result };
  if (chat && chat.messages.length < MESSAGES_MAX) {
    const saved = await AssistantChat.findOneAndUpdate({ _id: chat._id, userId }, { $push: { messages: message } }, { returnDocument: 'after' }).lean();
    if (!saved) throw ApiError.notFound('Conversation not found');
    return { data: { chatId: String(saved._id), title: saved.title, message }, meta: {} };
  }
  const created = await AssistantChat.create({ userId, title: question.slice(0, 80), messages: [message] });
  const extra = await AssistantChat.find({ userId }, { _id: 1 }).sort({ updatedAt: -1 }).skip(CHAT_MAX).lean(); // the oldest conversations make room
  if (extra.length) await AssistantChat.deleteMany({ _id: { $in: extra.map((c) => c._id) }, userId });
  return { data: { chatId: String(created._id), title: created.title, message }, meta: {} };
}

export async function listChats(userId) {
  const rows = await AssistantChat.aggregate([{ $match: { userId } }, { $sort: { updatedAt: -1 } }, { $limit: CHAT_MAX }, { $project: { title: 1, updatedAt: 1, count: { $size: '$messages' } } }]);
  return { data: { chats: rows.map(({ _id, ...r }) => ({ id: String(_id), ...r })), max: CHAT_MAX }, meta: {} };
}
export async function getChat(userId, id) {
  const c = await AssistantChat.findOne({ _id: id, userId }).lean();
  if (!c) throw ApiError.notFound('Conversation not found');
  return { data: shape(c), meta: {} };
}
export async function deleteChat(userId, id) {
  const r = await AssistantChat.deleteOne({ _id: id, userId });
  if (!r.deletedCount) throw ApiError.notFound('Conversation not found');
  return listChats(userId);
}
export async function deleteAllChats(userId) {
  await AssistantChat.deleteMany({ userId });
  return listChats(userId);
}

/** What the page needs before the first question: which AI is on, examples, and how the assistant was tested. */
export async function getStatus() {
  warmUp();
  const [providers, test] = await Promise.all([providerStatus(), ModelEvaluation.findOne({ module: 'M10' }, { _id: 0 }).sort({ trainedAt: -1 }).lean()]);
  return { data: { providers, aiOn: providers.some((p) => p.configured), personalAi: providers.some((p) => p.configured && p.personal), examples: EXAMPLES, test: test ? { results: test.results, data: test.data, notes: test.notes ?? [], testedAt: test.trainedAt } : null }, meta: {} };
}
