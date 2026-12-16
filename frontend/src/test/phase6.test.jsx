import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { EXPLAINERS, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import { EMPTY_PROFILE, QUESTION_GROUPS, QUESTIONS } from '../content/investorQuestions.js';
import { cautions, FEATURES, funnelReading, pastReading, reasons, riskReading } from '../content/recoReadings.js';
import InvestorProfilePage from '../pages/Recommendations/InvestorProfilePage.jsx';
import RecommendationsPage from '../pages/Recommendations/RecommendationsPage.jsx';
import { investorService, recoService } from '../services/reco.service.js';
import { watchlistService } from '../services/watchlist.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/reco.service.js', () => ({
  investorService: { get: vi.fn(), save: vi.fn(), remove: vi.fn() },
  recoService: { list: vi.fn(), evaluation: vi.fn() },
}));
vi.mock('../services/watchlist.service.js', () => ({ watchlistService: { list: vi.fn(), add: vi.fn(), remove: vi.fn() } }));
beforeEach(() => {
  vi.clearAllMocks();
  recoService.evaluation.mockResolvedValue({ data: null, meta: {} });
  watchlistService.list.mockResolvedValue({ data: { items: [] } });
});

// Made-up companies and answers.
const facts = { vol: 22, worstFall: -42, esgScore: null, quality: 81, pe: 12, dividendYield: 0.03, revenueGrowth: 0.12, netIncomeGrowth: -0.05, lossMaking: false, claimsToReview: 2, claims: 9, lastClose: 100 };
const item = (symbol, extra = {}) => ({
  rank: 1, symbol, name: `${symbol} Ltd`, sector: 'Banking', score: 91.2, ruleScore: 80, contentScore: 85, brokenLimits: [], missing: ['E'],
  news: { total: 1, positive: 0, negative: 1 }, facts,
  parts: [{ feature: 'quality', weight: 0.5, value: 81, points: 50 }, { feature: 'calm', weight: 0.3, value: 20, points: 0 }, { feature: 'E', weight: 0.2, value: null, points: 0 }],
  ...extra,
});
const reco = {
  data: {
    universe: 146, eligible: 26, funnel: [{ limit: 'tooBumpy', removed: 87 }], riskLevel: 'cautious',
    profile: { goal: 'income', esgImportance: 'high', minEsg: 'average', amount: 20000, preferredSectors: ['Banking'], avoidedSectors: ['Power'], horizon: 'over10', lossTolerance: 20 },
    methods: { hybrid: [item('AAA')], rule: [item('RRR')], content: [item('CCC', { brokenLimits: ['tooBumpy'] })] },
  },
  meta: { asOf: '2026-12-15' },
};
const risk = {
  level: 'balanced', score: 40, decidedBy: 'capacity', willingness: { score: 90, answers: [] },
  capacity: { score: 40, answers: [{ question: 'horizon', answer: 'over10', points: 40, max: 40 }] },
};

describe('Phase 6 readings', () => {
  test('risk, limits and past results in plain words', () => {
    expect(riskReading(risk)).toBe('You can take 40 out of 100 and want to take 90 out of 100. The lower one counts, so your situation decides your level.');
    expect(funnelReading({ eligible: 0, universe: 146 })).toBe('None of the 146 companies fit your limits.');
    expect(funnelReading({ eligible: 1, universe: 146 })).toBe('1 of the 146 companies fits your limits.');
    const past = (lo, hi) => ({ quarters: 13, profiles: { cautious: { hybrid: { ci95: [lo, hi] } } } });
    expect(pastReading(past(-0.02, 0.01))).toMatch(/not clearly better or worse/);
    expect(pastReading(past(-0.05, -0.01))).toMatch(/worse for the Cautious example than holding every company equally\. With only 13 quarters of data, this can easily be luck/);
  });

  test('reasons name only real strengths; cautions name weak and unknown things', () => {
    expect(reasons(item('A'))).toEqual(['Financial health 81 out of 100']);
    const growth = item('A', { parts: [{ feature: 'growth', weight: 1, value: 90, points: 100 }] });
    expect(reasons(growth)).toEqual(['Sales grew 12.0% and profit fell 5.0% last year']);
    const c = cautions(item('A'), 20).join(' | ');
    for (const t of ['Fell 42% at its worst', 'No ESG score', 'calm price', '1 bad-news headline']) expect(c).toContain(t);
    expect(cautions(item('A'), 50).join()).not.toContain('Fell');
  });

  test('every new card, question and term is explained', () => {
    for (const k of ['investorProfile', 'recommendations']) expect(PAGE_INTROS[k]?.summary, k).toBeTruthy();
    for (const k of [...QUESTION_GROUPS.map((g) => g.explain), 'profileSectors', 'riskLevel', 'recoLimits', 'recoList', 'recoTests']) {
      expect(EXPLAINERS[k]?.what, k).toBeTruthy();
    }
    for (const k of [...Object.values(FEATURES).map((f) => f.term), 'riskCapacity', 'riskWillingness', 'rulePoints', 'similarity', 'limitBreaks', 'recoFit', 'topSector', 'recoStability', 'likelyRange']) {
      expect(GLOSSARY[k], k).toBeTruthy();
    }
  });
});

describe('Investor profile page', () => {
  const answered = { ...EMPTY_PROFILE, ...Object.fromEntries(Object.values(QUESTIONS).map((q) => [q.key, q.options[0][0]])) };

  test('asks for missing answers instead of guessing them, then saves and shows the level', async () => {
    investorService.get.mockResolvedValue({ data: { profile: null, risk: null, sectors: ['Banking', 'Power'] }, meta: {} });
    investorService.save.mockResolvedValue({ data: { profile: answered, risk }, meta: {} });
    renderWithProviders(<InvestorProfilePage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Save my profile' }));
    expect(screen.getByText(`${Object.keys(QUESTIONS).length} questions have no answer yet.`)).toBeInTheDocument();
    expect(investorService.save).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText(QUESTIONS.goal.label)).toHaveFocus());
    for (const q of Object.values(QUESTIONS)) {
      await userEvent.selectOptions(document.getElementById(`q-${q.key}`), q.options[0][0]);
    }
    await userEvent.click(screen.getByRole('button', { name: /Amount and business types/ }));
    await userEvent.type(screen.getByLabelText(/About how much/), '25000');
    await userEvent.selectOptions(screen.getByLabelText('Business types to avoid'), 'Power');
    await userEvent.click(screen.getByRole('button', { name: 'Save my profile' }));
    await waitFor(() => expect(investorService.save).toHaveBeenCalledWith({ ...answered, amount: 25000, avoidedSectors: ['Power'] }));
    expect(within(await screen.findByTestId('risk-result')).getByText('Balanced')).toBeInTheDocument();
  });

  test('shows the saved answers and can delete them', async () => {
    investorService.get.mockResolvedValue({ data: { profile: { ...answered, goal: 'income' }, risk, sectors: ['Banking'] }, meta: {} });
    investorService.remove.mockResolvedValue({ data: {}, meta: {} });
    renderWithProviders(<InvestorProfilePage />);
    await screen.findByTestId('risk-result');
    expect(screen.getByLabelText(QUESTIONS.goal.label)).toHaveValue('income');
    expect(screen.getByLabelText(QUESTIONS.goal.label)).not.toBeVisible(); // saved answers stay folded away
    expect(screen.queryByText(/out of 100 and want to take/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Why this level?' }));
    expect(screen.getByText(/out of 100 and want to take/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete my profile' }));
    await waitFor(() => expect(screen.queryByTestId('risk-result')).not.toBeInTheDocument());
    expect(screen.getByLabelText(QUESTIONS.goal.label)).toHaveValue('');
    expect(screen.getByLabelText(QUESTIONS.goal.label)).toBeVisible();
  });
});

describe('Recommendations page', () => {
  test('without a profile it asks for one and shows no companies', async () => {
    recoService.list.mockResolvedValue({ data: null, meta: { needsProfile: true } });
    renderWithProviders(<RecommendationsPage />);
    expect(await screen.findByRole('link', { name: 'Create my investor profile' })).toHaveAttribute('href', '/onboarding');
    expect(screen.queryByText('Companies to look into')).not.toBeInTheDocument();
  });

  test('a short list first; reasons, warnings and score parts on demand', async () => {
    recoService.list.mockResolvedValue(reco);
    renderWithProviders(<RecommendationsPage />);
    expect(await screen.findByRole('link', { name: /AAA Ltd/ })).toHaveAttribute('href', '/stocks/AAA');
    expect(screen.getByText(/not investment advice/)).toBeInTheDocument();
    expect(screen.getByText('26 of the 146 companies fit your limits.')).toBeInTheDocument();
    expect(screen.queryByText('Financial health 81 out of 100')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Why it fits, and \d things to check$/ }));
    expect(screen.getByText('Financial health 81 out of 100')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'See how it was scored' }));
    expect(screen.getByText('50 of 50 points')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'green claims worth checking' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Environment not available' })).toBeInTheDocument();
    // a broken limit is never hidden behind a click
    await userEvent.selectOptions(screen.getByLabelText('Chosen by'), 'content');
    expect(screen.getByText('Breaks your limit: price too bumpy for your risk level')).toBeVisible();
    expect(screen.queryByText('AAA Ltd')).not.toBeInTheDocument();
  });

  test('test results load only when asked for', async () => {
    recoService.list.mockResolvedValue(reco);
    renderWithProviders(<RecommendationsPage />);
    await screen.findByText('AAA Ltd');
    expect(recoService.evaluation).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'How the methods were tested' }));
    expect(await screen.findByText('Not tested yet')).toBeInTheDocument();
  });

  test('saves one company or the whole list to the watchlist, and reports a full watchlist', async () => {
    const list = (...s) => ({ data: { items: s.map((symbol) => ({ symbol })) } });
    recoService.list.mockResolvedValue({ ...reco, data: { ...reco.data, methods: { ...reco.data.methods, hybrid: ['AAA', 'BBB', 'CCC'].map((x) => item(x)) } } });
    watchlistService.add.mockResolvedValueOnce(list('AAA'));
    renderWithProviders(<RecommendationsPage />);
    const star = await screen.findByRole('button', { name: 'Save AAA to watchlist' });
    await waitFor(() => expect(star).toBeEnabled());
    await userEvent.click(star);
    expect(await screen.findByRole('button', { name: 'Remove AAA from watchlist' })).toHaveAttribute('aria-pressed', 'true');
    watchlistService.add.mockResolvedValueOnce(list('AAA', 'BBB')).mockRejectedValueOnce(new Error('A watchlist holds at most 50 stocks'));
    await userEvent.click(screen.getByRole('button', { name: 'Save all to watchlist' }));
    expect(await screen.findByText('Watchlist: A watchlist holds at most 50 stocks')).toBeInTheDocument();
    expect(watchlistService.add.mock.calls.map(([x]) => x)).toEqual(['AAA', 'BBB', 'CCC']);
    expect(screen.getByRole('button', { name: 'Remove BBB from watchlist' })).toBeInTheDocument();
    watchlistService.add.mockResolvedValueOnce(list('AAA', 'BBB', 'CCC'));
    await userEvent.click(screen.getByRole('button', { name: 'Save all to watchlist' }));
    expect(await screen.findByRole('link', { name: 'All saved. Open my watchlist →' })).toHaveAttribute('href', '/watchlist');
  });

  test('an empty list is explained', async () => {
    recoService.list.mockResolvedValue({ ...reco, data: { ...reco.data, eligible: 0, methods: { hybrid: [], rule: [], content: [] } } });
    renderWithProviders(<RecommendationsPage />);
    expect(await screen.findByText('No company fits all your limits')).toBeInTheDocument();
  });
});
