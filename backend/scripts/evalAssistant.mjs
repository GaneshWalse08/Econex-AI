/**
 * Tests the research assistant on real ECONEX data.
 *   npm run assistant:eval                 planning (development questions), evidence search, number check
 *   npm run assistant:eval -- --held-out   planning on FINAL as well (only its first run, on 18 December 2026, was unseen)
 *   npm run assistant:eval -- --ai 20      also asks the configured free AI 20 questions (uses the daily allowance)
 *   npm run assistant:eval -- --save       stores the result, shown on the assistant page (module M10)
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { DEV, FINAL, FRESH, HELD_OUT } from './assistantQuestions.mjs';

const same = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

export function checkPlan([question, tools, companies, sector], plan) {
  const used = plan.calls.map((c) => c.tool);
  const kind = { help: 'help', unknown: 'none', outside: 'none', answer: 'answer' }[plan.kind];
  const options = tools.split('|');
  const toolOk = options.includes(kind) || (kind === 'answer' && tools.split('+').every((part) => part.split('|').some((t) => used.includes(t))));
  return { question, toolOk, companyOk: same(plan.companies, companies), sectorOk: !sector || plan.sectors.includes(sector), used, expected: tools, got: plan.companies };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);

/** One wrong detail at a time, the way a language model gets things wrong. Returns null when the line has nothing to change. */
export const CORRUPTIONS = {
  changedNumber: (t) => {
    const m = [...t.matchAll(/(?<![\w.,[])\d[\d,]*(?:\.\d+)?(?=%|\s(?:out of|lakh crore|crore)|[ ,.;)])/g)].find((x) => !/(?:NIFTY|Scope|FY)\s?$/i.test(t.slice(0, x.index)) && !/^ out of 100/.test(t.slice(x.index + x[0].length)) ? true : /^ out of 100/.test(t.slice(x.index + x[0].length)));
    if (!m) return null;
    const v = Number(m[0].replace(/,/g, ''));
    const wrong = m[0].includes('.') ? (v + 3.7).toFixed(1) : String(Math.round(v * 1.31) + 13);
    return t.slice(0, m.index) + wrong + t.slice(m.index + m[0].length);
  },
  wrongDirection: (t) => (/\b(up|down) \d/.test(t) ? t.replace(/\b(up|down)(?= \d)/, (w) => (w === 'up' ? 'down' : 'up')) : null),
  wrongUnit: (t) => (/lakh crore/.test(t) ? t.replace('lakh crore', 'crore') : null),
  unknownSource: (t) => (/\[\d+\]/.test(t) ? t.replace(/\[\d+\]/, '[99]') : null),
  invented: (t) => `${t}\n- Analysts expect a profit of ₹87,654 crore next year [1]`,
  advice: (t) => `${t}\n\nYou should buy this share [1].`,
};

async function main() {
  const arg = (name) => process.argv.indexOf(name);
  const { connectDB, disconnectDB } = await import('../src/config/db.js');
  const { env } = await import('../src/config/env.js');
  await connectDB(env.MONGODB_URI, { dnsServers: env.DNS_SERVERS });
  const { Company } = await import('../src/models/market.models.js');
  const { ReportPassage } = await import('../src/models/assistant.models.js');
  const { ModelEvaluation } = await import('../src/models/ml.models.js');
  const { buildAliases } = await import('../src/assistant/entities.js');
  const { planByRules } = await import('../src/assistant/planner.js');
  const { settle, answer } = await import('../src/services/assistant.service.js');
  const { runTools } = await import('../src/assistant/tools.js');
  const { builtInAnswer, withDates } = await import('../src/assistant/compose.js');
  const { checkAnswer } = await import('../src/assistant/guard.js');
  const search = await import('../src/assistant/search.js');
  const aliases = buildAliases(await Company.find({ inUniverse: true }, { symbol: 1, name: 1 }).lean());
  const results = {};

  // 1. Does it pick the right data?
  const plans = async (questions) => Promise.all(questions.map(async (q) => ({ q, plan: await settle(planByRules(q[0], { aliases }), q[0], aliases) })));
  const score = (list) => {
    const rows = list.map(({ q, plan }) => checkPlan(q, plan));
    const ok = (r) => r.toolOk && r.companyOk && r.sectorOk;
    rows.filter((r) => !ok(r)).forEach((r) => console.log(`  miss: ${r.question} | want ${r.expected} | got ${r.used.join(',') || '(none)'} ${r.got.join(',')}`));
    return { questions: rows.length, right: rows.filter(ok).length, rightData: round(mean(rows.map((r) => Number(r.toolOk)))), rightCompany: round(mean(rows.map((r) => Number(r.companyOk)))) };
  };
  const dev = await plans([...DEV, ...HELD_OUT, ...FRESH]);
  results.planDev = score(dev);
  console.log('Planning, development questions', results.planDev);
  if (process.argv.includes('--plan-only')) process.exit(0);
  const held = arg('--held-out') > 0 ? await plans(FINAL) : [];
  if (held.length) { results.plan = score(held); console.log('Planning, held-out questions', results.plan); }

  // 2. Does it find the right passage in a report? Same questions as the Module 5 benchmark.
  const topics = JSON.parse(await readFile(new URL('./retrievalTopics.json', import.meta.url), 'utf8'));
  const by = new Map();
  for await (const p of ReportPassage.find({}).lean().cursor({ batchSize: 2000 })) { if (!by.has(p.symbol)) by.set(p.symbol, []); by.get(p.symbol).push(p); }
  const vectors = new Map();
  for (const t of topics) for (const style of ['plain', 'keyword']) vectors.set(t[style], await search.embed(t[style]));
  const found = { plain: [], keyword: [] };
  const words = { plain: [], keyword: [] };
  for (const rows of by.values()) {
    for (const t of topics) {
      const relevant = new Set(rows.filter((r) => t.sections.includes(r.section)).map((r) => r._id));
      if (!relevant.size || relevant.size === rows.length) continue;
      for (const style of ['plain', 'keyword']) {
        found[style].push(Number(search.rank(rows, t[style], vectors.get(t[style])).slice(0, 5).some((r) => relevant.has(r._id))));
        words[style].push(Number(search.rank(rows, t[style], null).slice(0, 5).some((r) => relevant.has(r._id))));
      }
    }
  }
  results.search = { questions: found.plain.length + found.keyword.length, companies: by.size, plain: round(mean(found.plain)), keyword: round(mean(found.keyword)), plainKeywordOnly: round(mean(words.plain)), keywordKeywordOnly: round(mean(words.keyword)) };
  console.log('Right passage among the 5 shown', results.search);

  // 3. Does the check let correct answers through and stop wrong ones?
  const usable = [...dev, ...held].filter(({ plan }) => plan.kind === 'answer' && !plan.calls.some((c) => c.tool.startsWith('my_')));
  const guard = { correct: 0, correctPassed: 0, wrong: 0, wrongStopped: 0, byKind: {} };
  for (const { q, plan } of usable) {
    const sources = withDates((await runTools(plan.calls, {}, (tool, err) => console.log('  tool failed', tool, err.message))).sources);
    if (!sources.length) continue;
    const text = builtInAnswer({ question: q[0], sources, plan });
    const good = checkAnswer(text, sources, q[0]);
    guard.correct += 1;
    guard.correctPassed += Number(good.ok);
    if (!good.ok) console.log('  correct answer stopped:', q[0], good.problems.slice(0, 3));
    for (const [kind, corrupt] of Object.entries(CORRUPTIONS)) {
      const bad = corrupt(text);
      if (!bad || bad === text) continue;
      const stopped = !checkAnswer(bad, sources, q[0]).ok;
      const k = (guard.byKind[kind] ??= { tried: 0, stopped: 0 });
      k.tried += 1; k.stopped += Number(stopped);
      guard.wrong += 1; guard.wrongStopped += Number(stopped);
      if (!stopped && process.argv.includes('--verbose')) console.log(`  not stopped (${kind}):`, q[0]);
    }
  }
  results.guard = guard;
  console.log('Number check', JSON.stringify(guard));

  // 4. The free AI, when a key is set
  if (arg('--ai') > 0) {
    const n = Number(process.argv[arg('--ai') + 1]) || 20;
    const ai = { asked: 0, shown: 0, reasons: {}, ms: [] };
    const step = Math.max(1, Math.floor(usable.length / n));
    for (const { q } of usable.filter((_, i) => i % step === 0).slice(0, n)) {
      const t = Date.now();
      const a = await answer({ question: q[0], userId: 'evaluation' });
      ai.asked += 1; ai.shown += Number(a.mode === 'ai'); ai.ms.push(Date.now() - t);
      if (a.mode !== 'ai') ai.reasons[a.why] = (ai.reasons[a.why] ?? 0) + 1;
      console.log(`  [${a.provider ?? a.why}] ${q[0]}\n${a.text.split('\n').map((l) => `      ${l}`).join('\n')}`);
      await new Promise((r) => { setTimeout(r, 6500); }); // stays under 10 requests a minute
    }
    results.ai = { asked: ai.asked, shown: ai.shown, reasons: ai.reasons, medianSeconds: round([...ai.ms].sort((a, b) => a - b)[Math.floor(ai.ms.length / 2)] / 1000) };
    console.log('AI answers', results.ai);
  }

  if (process.argv.includes('--save')) {
    const doc = { module: 'M10', task: 'assistant', target: 'assistant', model: 'rules+minilm+guard', version: 'assistant-v1.0', trainedAt: new Date(), results,
      data: { devQuestions: DEV.length + HELD_OUT.length + FRESH.length, heldOutQuestions: FINAL.length, earlierFirstRuns: [{ questions: 60, right: 51 }, { questions: 56, right: 45 }], passages: [...by.values()].reduce((s, r) => s + r.length, 0) },
      notes: ['The test questions were written by the developer, so real users may word things in ways the test does not cover.', 'The wrong answers for the number check were made by changing correct ones; a language model can also make mistakes of other kinds.'] };
    const old = await ModelEvaluation.findOne({ module: 'M10' }).lean();
    if (!results.ai && old?.results?.ai) doc.results.ai = old.results.ai;
    if (old?.results?.plan) doc.results.plan = old.results.plan; // the first, unseen run stays the reported one
    await ModelEvaluation.collection.replaceOne({ module: 'M10', model: doc.model }, doc, { upsert: true });
    console.log('saved');
  }
  await disconnectDB();
  process.exit(0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
