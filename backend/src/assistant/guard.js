/**
 * Checks an AI-written answer before anyone sees it. The AI only puts ECONEX's facts into words, so:
 *   - every number must stand in the sources the same line cites, with the same unit (shorter rounding is fine)
 *   - "up 5%" must not become "down 5%"
 *   - every citation must exist, and the answer must cite something
 *   - no instruction to buy or sell, no promise about the future
 * What it cannot see: numbers written as words ("five") and wrong reasoning between correct numbers.
 */
const UNIT = '(?:\\s?(%|per ?cent|percent|lakh crore|crore|lakh|billion|million|trillion))?';
const NUMBER = new RegExp(`(?<![A-Za-z0-9.,])(?:₹\\s?)?(\\d[\\d,]*(?:\\.\\d+)?)${UNIT}(?![A-Za-z0-9])`, 'gi');
/** Names that contain a number and say nothing: never treated as facts. */
const NAMES = /NIFTY\s?(?:50|500|100)|Scope\s?[123](?:\s?(?:,|and|\+|&)\s?(?:Scope\s?)?[123])*|CO2e?|52[- ]week|out of 100|\/100\b|24\/7|₹1(?= of| that)/gi;
const UP = /\b(up|rose|risen|rise|rises|gain(?:ed|s)?|grew|grown|growth|increas(?:e|ed|es)|climbed|higher by|jumped)\b/gi;
const DOWN = /\b(down|fell|fallen|fall|falls|lost|drop(?:ped|s)?|declin(?:e|ed|es)|decreas(?:e|ed|es)|slipped|shrank|lower by)\b/gi;
const ADVICE = /\b(you (should|must|need to|ought to) (buy|sell|invest|hold|exit|avoid buying)|i (recommend|suggest|advise) (you )?(to )?(buy|sell|invest|hold)|(it is|it's|now is) a (good|great|bad) time to (buy|sell|invest)|strong buy|definitely (buy|sell)|is a (good|great|safe|must) (buy|investment))/i;
/** "ECONEX cannot decide whether you should buy" is the honest refusal, not advice. */
const REFUSAL = /\b(?:cannot|can't|can not|does not|doesn't|unable to|not able to)\s+(?:decide|tell|say|advise|recommend|judge)(?:\s+you)?\s+(?:if|whether)\s+you\s+should\s+(?:buy|sell|hold|invest)\b/gi;
const PROMISE = /\b(guaranteed (return|profit|to)|will (definitely|certainly|surely) (rise|fall|grow|go|give|increase|double)|risk[- ]free return|cannot lose|can't lose|sure shot)\b/i;

const unitOf = (u) => (u ? u.toLowerCase().replace(/per ?cent|percent/, '%') : '');
const last = (text, rx) => { let at = -1; for (const m of text.matchAll(rx)) at = m.index; return at; };
const direction = (before) => { const [u, d] = [last(before, UP), last(before, DOWN)]; return u < 0 && d < 0 ? 0 : u > d ? 1 : -1; };

/** Every number in a text: {raw, value, decimals, unit, dir}. dir = the up/down word just before it, 0 if there is none. */
export function numbersIn(text) {
  const clean = text.replace(/\[\d+(?:\s*,\s*\d+)*\]/g, ' ').replace(NAMES, (m) => ' '.repeat(m.length)).replace(/[−–](?=₹?\d)/g, '-');
  return [...clean.matchAll(NUMBER)].map((m) => {
    const digits = m[1].replace(/,+$/, '').replace(/,/g, '');
    const start = Math.max(0, clean.slice(0, m.index).search(/[^.;:!?\n]*$/));
    return { raw: m[0].trim(), value: Number(digits), decimals: digits.split('.')[1]?.length ?? 0, unit: unitOf(m[2]), dir: direction(clean.slice(Math.max(start, m.index - 45), m.index)) };
  });
}

const sourceText = (s) => tidy([s.title, s.summary, s.asOfText, s.asOfLabel, ...(s.lines ?? []), ...(s.quotes ?? []).flatMap((q) => [q.text, q.where, q.why])].filter(Boolean).join('\n'));
const round = (v, d) => Math.round((v + Number.EPSILON) * 10 ** d) / 10 ** d;

function known(n, facts) {
  const same = facts.filter((f) => (n.unit === f.unit || !n.unit) && (f.value === n.value || (n.decimals < f.decimals && round(f.value, n.decimals) === n.value)));
  if (!same.length) return 'missing';
  const told = same.filter((f) => f.dir !== 0);
  return n.unit === '%' && n.dir !== 0 && told.length === same.length && told.every((f) => f.dir !== n.dir) ? 'direction' : 'ok';
}

/** Some models write 【1】 for [1], special spaces and hyphens, and "FY 2025-26" for FY26. Same meaning, one spelling. */
export const tidy = (t) => t.replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[\u200b\u2060\ufeff]/g, '').replace(/[\u2010\u2011]/g, '-')
  .replace(/【\s*(\d+(?:\s*,\s*\d+)*)[^】\n]{0,20}】/g, '[$1]').replace(/(\S)(\[\d)/g, (_, a, b) => (/[\](]/.test(a) ? a + b : `${a} ${b}`))
  .replace(/\bFY[ -]?20(\d\d)[-–](?:20)?(\d\d)\b/g, (m, a, b) => (Number(b) === (Number(a) + 1) % 100 ? `FY${b}` : m)).replace(/\bFY[ -](\d\d)\b/g, 'FY$1');

/** {ok, text, problems: [string], numbers}. `text` has a missing citation added when only one source can be meant. */
export function checkAnswer(answer, sources, question = '') {
  const problems = [];
  const ids = new Set(sources.map((s) => s.id));
  const facts = new Map(sources.map((s) => [s.id, numbersIn(sourceText(s))]));
  const years = new Set(sources.flatMap((s) => sourceText(s).match(/\bFY\s?\d{2,4}\b/g) ?? []).map((y) => y.replace(/\s/g, '')));
  const asked = numbersIn(question);
  let count = 0;
  const lines = tidy(answer).trim().split('\n').map((line) => {
    const cited = [...line.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(',').map(Number));
    for (const id of cited) if (!ids.has(id)) problems.push(`[${id}] is not one of the sources`);
    for (const y of line.match(/\bFY\s?\d{2,4}\b/g) ?? []) if (!years.has(y.replace(/\s/g, ''))) problems.push(`${y} is not in the sources`);
    const nums = numbersIn(line.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, ''));
    const valid = cited.filter((id) => ids.has(id));
    const use = valid.length ? valid : [...ids];
    const holders = new Map();
    for (const n of nums) {
      if (asked.some((a) => a.value === n.value)) continue;
      count += 1;
      const verdicts = use.map((id) => [id, known(n, facts.get(id))]);
      if (verdicts.some(([, v]) => v === 'ok')) verdicts.filter(([, v]) => v === 'ok').forEach(([id]) => holders.set(id, (holders.get(id) ?? 0) + 1));
      else problems.push(verdicts.some(([, v]) => v === 'direction') ? `${n.raw} has the wrong direction (up instead of down, or the other way round)` : `${n.raw} is not in ${valid.length ? `source ${valid.join(' or ')}` : 'the sources'}`);
    }
    if (!valid.length && holders.size) {
      const full = [...holders].filter(([, c]) => c === Math.max(...holders.values())).map(([id]) => id);
      return `${line.trimEnd()} [${full[0]}]`;
    }
    return line;
  });
  const text = lines.join('\n');
  if (!/\[\d+(?:\s*,\s*\d+)*\]/.test(text)) problems.push('no source is cited');
  if (ADVICE.test(text.replace(REFUSAL, ' '))) problems.push('it tells the reader to buy or sell');
  if (PROMISE.test(text)) problems.push('it promises something about the future');
  if (text.length > 4000) problems.push('it is too long');
  return { ok: problems.length === 0, text, problems: [...new Set(problems)], numbers: count };
}
