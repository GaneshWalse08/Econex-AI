/**
 * Phase 9, Model Evaluation page: plain words for each job ECONEX wanted a model for. The numbers come from the stored tests
 * (ml-service/src/mlops/check.py); nothing here computes a result, it only says it in words.
 */
import { formatDateIST, formatNumber, formatRupeeCompact } from '../utils/format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const of100 = (v) => Math.round(v * 100);
const n1 = (v) => formatNumber(v, 1);
const middle = (j) => (/sector/i.test(j.simpleName ?? '') ? 'the middle company of the same sector' : 'the middle of all companies');

// show(v) = the value next to the bar; size(v) = its length, 0 to 1
const score = { show: (v) => `${of100(v)} of 100`, size: (v) => v };

export const JOBS = {
  news_sentiment: {
    title: 'Reading the mood of news', page: '/news', ...score, measure: 'Test score', term: 'macroF1', simple: 'Counting good and bad words',
    what: 'Reads a headline and says whether it is good, neutral or bad for a company.',
    result: (j) => (isNum(j.right) ? `It read about ${of100(j.right)} of 100 test headlines correctly.` : null),
    test: 'Tested on Indian news headlines the model had never seen, each labelled by people.',
    elsewhere: 'On Twitter posts about shares, which it never practised on,',
    careful: 'It reads the headline only, not the whole article.',
  },
  claim_detection: {
    title: 'Finding environmental claims', page: '/greenwashing', ...score, measure: 'Test score', term: 'f1', simple: 'Searching for green words',
    what: 'Finds the sentences in a company’s report that make a claim about the environment.',
    result: (j) => (isNum(j.right) ? `It judged about ${of100(j.right)} of 100 test sentences correctly.` : null),
    test: 'Tested on report sentences kept aside, and on sentences from a different source.',
    elsewhere: 'On sentences from a different source',
    careful: 'It can miss claims that are worded differently from the ones it learned from.',
  },
  greenwashing_classification: {
    title: 'Marking vague claims to check', page: '/greenwashing', ...score, measure: 'Test score', term: 'f1', simple: 'Searching for vague words',
    what: 'Marks green claims that sound vague, so that a person can check them. It never says a company is greenwashing.',
    result: (j) => (isNum(j.right) && j.right < 1 ? `It judged about ${of100(j.right)} of 100 test sentences correctly, so roughly 1 in ${Math.round(1 / (1 - j.right))} is wrong.` : null),
    test: 'Tested on companies whose sentences were not used for learning, in 15 rounds.',
    careful: 'Treat a mark as “worth a look”, never as proof.',
  },
  evidence_retrieval: {
    title: 'Finding proof in a report', page: '/greenwashing', ...score, measure: 'Right passage found', simple: 'Searching for the same words',
    what: 'Looks in the company’s own report for passages that could support a claim.',
    result: (j) => `The right passage was among its first 5 results in ${of100(j.ours)} of 100 searches.`,
    test: 'Tested with questions whose right passage was already known.',
    careful: 'A passage on the same subject is not yet proof of the claim.',
  },
  energy: {
    title: 'Estimating energy use', page: '/esg/prediction', show: (v) => `${n1(10 ** v)} times off`, size: (v) => (10 ** v - 1) / 5, measure: 'Usual error', less: true, simple: (j) => `Guessing ${middle(j)}`,
    what: 'Estimates how much energy a company uses when it has not published a report.',
    result: (j) => `An estimate is usually about ${n1(10 ** j.ours)} times too high or too low. It shows the rough size, not the exact amount.`,
    test: 'Each company was estimated by a model that had not seen it, then compared with its real figure, in 5 rounds.',
    careful: 'Always shown as an estimate, with a likely range.',
  },
  recommendation: {
    title: 'Matching companies to you', page: '/recommendations', show: (v) => `${formatNumber(v, 0)} of 100`, size: (v) => v / 100, measure: 'Match with the answers', simple: 'Listing the biggest companies',
    what: 'Ranks companies by how well they match your investor profile.',
    result: (j) => (j.limitBreaks?.ours === 0 ? 'It never broke a limit, such as “no very risky shares”, in any of the test lists.' : null),
    test: 'Tested with 500 made-up investors. No real people were tested.',
    careful: 'A good match is not a promise that the share will do well.',
  },
  portfolio: {
    title: 'Building a calmer portfolio', page: '/portfolios/new', show: (v) => `${n1(v * 100)}%`, size: (v) => v / 0.25, measure: 'Usual swing in a year', term: 'realisedVol', less: true, simple: 'Equal amounts in every company',
    what: 'Divides your money so that the total goes up and down less.',
    result: (j) => `For ₹10,000, a usual swing in a year was about ₹${formatNumber(j.ours * 10000, 0)} instead of ₹${formatNumber(j.simple * 10000, 0)}.${j.returnProven === false ? ' It did not clearly earn more for the risk taken.' : ''}`,
    test: 'Replayed on past prices, month by month, using only what was known at the time.',
    careful: 'The past does not promise the future. Today’s list of companies was used for the past, so the real results would probably have been worse.',
  },
  assistant: {
    title: 'Answering your questions', page: '/assistant', ...score, measure: 'Right passage found', simple: 'Searching for the same words',
    what: 'Finds the facts for your question and checks every number before you see the answer.',
    result: (j) => (isNum(j.held?.asked) ? `It chose the right data for ${j.held.right} of ${j.held.asked} test questions, and stopped ${formatNumber(j.guard?.stopped, 0)} of ${formatNumber(j.guard?.wrong, 0)} made-up wrong answers.` : null),
    test: 'The bars show plainly worded questions about company reports.',
    careful: 'The test questions were written by the developer, so real questions may go less well. Open the sources to check.',
  },
  esg_score: { title: 'Guessing the ESG score' },
  esg_e: { title: 'Guessing the Environment score' },
  esg_s: { title: 'Guessing the Social score' },
  esg_g: { title: 'Guessing the Governance score' },
  emissions: { title: 'Estimating greenhouse gases', times: true },
  water: { title: 'Estimating water use', times: true },
  news_impact: { title: 'Predicting prices from news' },
};

export const simpleText = (j) => {
  const s = JOBS[j.key].simple;
  return typeof s === 'function' ? s(j) : s;
};

/** One sentence for a job whose model is not used. */
export function notUsedReading(j) {
  if (j.gate === 'not_tested' || !isNum(j.ours) || !isNum(j.simple)) return 'There is no stored test result yet.';
  if (j.key === 'news_impact') {
    return `It guessed up or down correctly ${of100(j.ours)} times out of 100. Always giving the same answer was right ${of100(j.simple)} times. So ECONEX shows no price forecast.`;
  }
  const say = JOBS[j.key]?.times ? (v) => `${n1(10 ** v)} times too high or too low` : (v) => `${n1(v)} points off`;
  const [a, b] = [say(j.ours), say(j.simple)];
  if (a === b) return `The model was usually ${a}, the same as simply guessing ${middle(j)}.`;
  return `The model was usually ${a}. Simply guessing ${middle(j)} was ${b}. ${j.ours < j.simple ? 'Such a small difference could be luck.' : 'So the simple guess was better.'}`;
}

const elsewhereKnown = (j) => isNum(j.elsewhere?.ours) && isNum(j.elsewhere?.simple);

export const elsewhereReading = (j) => (elsewhereKnown(j)
  ? `${JOBS[j.key].elsewhere} it scored only ${of100(j.elsewhere.ours)} of 100; the simple way scored ${of100(j.elsewhere.simple)}.` : null);

/** Shown on the card itself, not only under "More details": the simple way did better there. */
export const weakElsewhere = (j) => elsewhereKnown(j) && j.elsewhere.ours <= j.elsewhere.simple;

/** What the model did on the test cases that look most like today's. */
export function similarReading(key, s) {
  if (!s) return null;
  if (key === 'news_sentiment') {
    return `Today’s headlines are longer than most test headlines. Of the ${s.n} test headlines that were as long, it read ${of100(s.right)} of 100 correctly, against ${of100(s.otherRight)} of 100 for the shorter ones.`;
  }
  if (key === 'energy') {
    return `The companies it estimates are much smaller than those it learned from: only ${s.asSmall} tested ${s.asSmall === 1 ? 'company was' : 'companies were'} as small as a typical one, so we cannot be sure. For the smallest third of the tested companies, estimates were about ${n1(s.timesOff)} times off; for the larger ones, ${n1(s.otherTimesOff)} times.`;
  }
  return null;
}

export function overallReading(jobs) {
  const used = jobs.filter((j) => j.inUse);
  const good = used.filter((j) => j.gate === 'passed').length;
  return { used: used.length, good, dropped: jobs.filter((j) => !j.inUse && j.gate === 'failed').length, allGood: used.length > 0 && good === used.length };
}

// ── Health checks ───────────────────────────────────────────────────────────────
export const STATUS = {
  ok: { label: 'All checks fine', tone: 'success', text: 'The data is up to date and no tested model was changed.' },
  look: { label: 'Needs a look', tone: 'warning', text: 'The models passed their tests, but something above needs attention.' },
  problem: { label: 'Problem found', tone: 'danger', text: 'Do not rely on the model named above until this is fixed.' },
};

export const FRESH = {
  prices: 'Share prices', news: 'News', recommendations: 'Numbers behind the recommendations', financials: 'Company accounts', esg: 'ESG reports',
};
const FILES = { esg_prediction: 'ESG estimates', greenwashing: 'Greenwashing analysis', news_sentiment: 'News mood' };
const PARTS = { jobs: 'the test results', files: 'the model files', inputs: 'whether the data has changed', freshness: 'how new the data is' };

export function attentionText(a) {
  if (a.kind === 'gate') return `“${JOBS[a.key]?.title ?? a.key}” is used although it did not beat the simple way.`;
  if (a.kind === 'files') return `The model files of “${FILES[a.key] ?? a.key}” are not the ones that were tested.`;
  if (a.kind === 'late') return `${FRESH[a.key] ?? a.key}: no recent update.`;
  return `Could not check ${PARTS[a.key] ?? a.key}.`;
}

export function freshText(f) {
  if (f.status === 'none') return 'nothing stored yet';
  if (f.key === 'esg') return `${f.companies} companies, newest year up to ${formatDateIST(f.at)}`;
  return `up to ${formatDateIST(f.at)}`;
}

export function fileRows(files) {
  return Object.entries(files?.folders ?? {}).map(([k, f]) => ({
    key: k, label: FILES[k] ?? k, ok: f.status === 'same', bad: f.status === 'changed',
    text: { same: 'yes, exactly the same files', changed: 'no, changed since the test' }[f.status] ?? 'not on this computer, so not checked',
  }));
}

const pct = (v) => `${of100(v)}%`;
const rupees = (v) => formatRupeeCompact(Math.exp(v)); // stored as a natural logarithm
const mood = (m) => [['positive', 'good'], ['neutral', 'neutral'], ['negative', 'bad']].map(([k, word]) => `${pct(m[k] ?? 0)} ${word}`).join(', ');
const INPUTS = {
  'news_sentiment:moods': ['Share of good and bad news', mood],
  'news_sentiment:words': ['Length of a headline', (v) => `${n1(v)} words`],
  'news_sentiment:sure': ['How sure the model is', pct],
  'recommendation:vol': ['Price swings of the companies', (v) => `${n1(v)}% a year`],
  'recommendation:worstFall': ['Worst fall of the companies', (v) => `${n1(v)}%`],
  'recommendation:pe': ['Price compared with profit (P/E)', n1],
  'recommendation:marketCap': ['Market value of the companies', formatRupeeCompact],
  'recommendation:esgScore': ['ESG scores', n1],
  'portfolio:marketMoves': ['How much the market moves', (v) => `${n1(v * 100)}% a year`],
  'energy:logRevenue': ['Yearly sales', rupees],
  'energy:logAssets': ['Everything the company owns', rupees],
  'energy:logMarketCap': ['Market value', rupees],
  'energy:fixedAssetShare': ['Share in buildings and machines', pct],
  'energy:capexIntensity': ['Share of sales spent on new buildings and machines', pct],
};

export const CHANGE = {
  same: { label: 'Same', tone: 'success' },
  unsure: { label: 'Not sure', tone: 'neutral' },
  slight: { label: 'A little different', tone: 'neutral' },
  changed: { label: 'Clearly different', tone: 'warning' },
  too_few: { label: 'Too little data', tone: 'neutral' },
};

const known = (v) => v !== undefined && v !== null;

export function inputRows(inputs) {
  return (inputs ?? []).map((i) => {
    const key = `${i.job}:${i.what}`;
    const [label, show] = INPUTS[key] ?? [i.what, String];
    // A typical daily move is about zero in any market; the size of the moves is what matters.
    const [then, now] = i.what === 'marketMoves' ? [i.swingThen, i.swingNow] : [i.then, i.now];
    return { key, job: JOBS[i.job]?.title ?? i.job, label, then: known(then) ? show(then) : '—', now: known(now) ? show(now) : '—', status: i.status, psi: i.psi };
  });
}
