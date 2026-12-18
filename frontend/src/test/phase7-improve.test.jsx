import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { chartColors } from '../charts/theme.js';
import { sectorColours } from '../components/portfolio/ImproveParts.jsx';
import { startLimits } from '../components/portfolio/PortfolioParts.jsx';
import { companyColours, slicesOf, wholePercents } from '../components/portfolio/SimpleParts.jsx';
import { EXPLAINERS, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import { changeReason, CHOICES, frontierReading, improveHeadline, pastGrowthNote } from '../content/portfolioReadings.js';
import OptimizerPage from '../pages/Portfolios/OptimizerPage.jsx';
import PortfolioDetailPage from '../pages/Portfolios/PortfolioDetailPage.jsx';
import { portfolioService } from '../services/portfolio.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/portfolio.service.js', () => ({
  portfolioService: { optimize: vi.fn(), suggest: vi.fn(), evaluation: vi.fn(), list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), improve: vi.fn() },
}));
vi.mock('../services/reco.service.js', () => ({ investorService: { get: vi.fn().mockResolvedValue({ data: null, meta: {} }) }, recoService: { list: vi.fn() } }));
vi.mock('../services/watchlist.service.js', () => ({ watchlistService: { list: vi.fn().mockResolvedValue({ data: { items: [] } }) } }));
vi.mock('../services/stock.service.js', () => ({ stockService: { list: vi.fn().mockResolvedValue({ data: { items: [] } }) } }));

// Made-up companies and numbers.
const facts = (vol, fall, esg, largest, sectors) => ({ volatility: vol, worstFall: fall, esgScore: esg, esgCovered: 1, largest, holdings: 2, sectors, riskShare: { AAA: 0.8, BBB: 0.2 } });
const period = (years, worst, typical, best) => ({ years, count: 50, worst, typical, best, shareBelowStart: 0.1, worstFrom: '2020-01-01', bestFrom: '2021-01-01' });
const outcome = (t) => ({ from: '2017-01-02', to: '2026-12-16', amount: 100000, periods: { 1: period(1, 80000, 110000 * t, 150000), 3: period(3, 90000, 140000 * t, 200000), 5: { years: 5, count: 0 } } });
const improved = {
  goal: 'balanced_risk', goalLabel: 'Balanced risk', total: 100000, valueNow: 99900, cash: 100, extra: 0,
  before: { holdings: [{ symbol: 'AAA', name: 'Aaa Bank', shares: 70, price: 1000, value: 70000, weight: 0.7 }, { symbol: 'BBB', name: 'Bbb Power', shares: 299, price: 100, value: 29900, weight: 0.299 }],
    facts: facts(0.2, -0.3, 50, 0.7, [{ sector: 'Banking', weight: 0.7 }, { sector: 'Power', weight: 0.3 }]) },
  after: { holdings: [{ symbol: 'AAA', name: 'Aaa Bank', shares: 40, price: 1000, value: 40000, weight: 0.4 }, { symbol: 'BBB', name: 'Bbb Power', shares: 599, price: 100, value: 59900, weight: 0.599 }],
    cash: 100, notBought: [], facts: facts(0.15, -0.22, 54, 0.6, [{ sector: 'Power', weight: 0.6 }, { sector: 'Banking', weight: 0.4 }]) },
  trades: [{ symbol: 'AAA', name: 'Aaa Bank', action: 'sell', before: 70, after: 40, change: -30, price: 1000, value: -30000 }, { symbol: 'BBB', name: 'Bbb Power', action: 'buy', before: 299, after: 599, change: 300, price: 100, value: 30000 }],
  sold: 30000, bought: 30000, turnover: 0.3, costEstimate: 120, costRate: 0.002,
  weak: [{ symbol: 'AAA', name: 'Aaa Bank', sector: 'Banking', weight: 0.7, riskShare: 0.8, rank: 40, reasons: [{ rule: 'tooBig', text: 'It holds 70% of the money, more than the 20% limit.' }],
    alternatives: [{ symbol: 'CCC', name: 'Ccc Bank', rank: 3 }] }],
  rankedOf: 100, profileUsed: false,
  outcomes: { before: outcome(1.2), after: outcome(1), nifty: outcome(0.9) },
  frontier: { curve: [{ risk: 0.12, ret: 0.08 }, { risk: 0.14, ret: 0.1 }, { risk: 0.18, ret: 0.13 }], points: { before: { risk: 0.2, ret: 0.1 }, after: { risk: 0.15, ret: 0.1 }, equal: { risk: 0.16, ret: 0.09 } }, years: 3 },
  limits: { maxStock: 0.5, maxSector: 0.6, keep: [], notes: [] }, stuck: [], dropped: [], added: [], stocks: ['AAA', 'BBB'],
  sectors: { AAA: 'Banking', BBB: 'Power', CCC: 'Banking' }, names: { AAA: 'Aaa Bank', BBB: 'Bbb Power', CCC: 'Ccc Bank' },
  market: { from: '2025-12-09', to: '2026-12-16', days: 252 }, pricesAsOf: '2026-12-16', generatedAt: 'x', portfolio: { id: 'p1', name: 'My first', startedOn: '2026-11-02' },
};
const list = { portfolios: [{ _id: 'p0', name: 'Other one', holdings: [{}] }, { _id: 'p1', name: 'My first', holdings: [{}, {}] }], max: 20 };

beforeEach(() => {
  vi.clearAllMocks();
  portfolioService.evaluation.mockResolvedValue({ data: null, meta: { tested: false } });
  portfolioService.list.mockResolvedValue({ data: list, meta: {} });
  portfolioService.improve.mockResolvedValue({ data: improved, meta: {} });
});

describe('improving a saved portfolio: words', () => {
  test('the page, every card and every new term is explained', () => {
    expect(PAGE_INTROS.improvePortfolio?.summary).toBeTruthy();
    for (const k of ['improveBeforeAfter', 'improveTrades', 'improveWeak', 'improveOutcomes', 'improveFrontier']) expect(EXPLAINERS[k]?.what, k).toBeTruthy();
    for (const k of ['efficientFrontier', 'turnover', 'hindsight', 'pastPeriods']) expect(GLOSSARY[k], k).toBeTruthy();
  });

  test('the headline says what the changes do, and says so when they are not worth it', () => {
    const mixWith = (after, extra = {}) => ({ ...improved, ...extra, after: { ...improved.after, facts: { ...improved.after.facts, ...after } } });
    expect(improveHeadline(improved)).toEqual({ title: '2 changes can make your portfolio calmer and greener', text: 'In the past it would have moved up and down by about 15% a year, instead of 20%.' });
    expect(improveHeadline(mixWith({ volatility: 0.2 })).title).toBe('2 changes can make your portfolio greener');
    expect(improveHeadline(mixWith({ volatility: 0.25, esgScore: 50 })).title).toBe('These changes would not make your portfolio calmer');
    expect(improveHeadline(mixWith({ volatility: 0.2, esgScore: 50 })).title).toBe('These changes would make little difference');
    expect(improveHeadline({ ...improved, turnover: 0.01 }).title).toMatch(/already very close/);
    expect(improveHeadline({ ...improved, trades: improved.trades.map((t) => ({ ...t, action: 'keep' })) }).title).toBe('Your portfolio is already fine for this goal');
  });

  test('every change has a reason that fits its own numbers', () => {
    const [sell, buy] = improved.trades;
    expect(changeReason(sell, improved)).toBe('70% of your money is in this one company. That is above the 50% limit: if it falls, you lose a lot at once.');
    expect(changeReason(buy, improved)).toBe('It is one of your calmer shares: it causes only 20% of the ups and downs with 30% of your money.');
    const free = { ...improved, limits: { ...improved.limits, maxStock: 1, maxSector: 1 } };
    expect(changeReason(sell, { ...free, before: { ...free.before, facts: { ...free.before.facts, riskShare: { AAA: 0.9 } } } })).toBe('It jumps around a lot: it causes 90% of the ups and downs with only 70% of your money.');
    expect(changeReason(sell, { ...improved, dropped: ['AAA'] })).toBe('You chose to take it out.');
    expect(changeReason(buy, { ...improved, added: ['BBB'] })).toBe('You chose to add it.');
    for (const goal of Object.keys(CHOICES)) for (const t of improved.trades) expect(changeReason(t, { ...free, goal })).not.toMatch(/undefined|NaN|will (rise|earn)|guarantee/);
  });

  test('it admits when the old portfolio grew more in the past', () => {
    expect(pastGrowthNote(improved)).toBe('in a typical 3 years in the past, your portfolio as it is grew more (₹1,00,000 became ₹1,68,000, against ₹1,40,000 after the changes). The changes aim for less risk, not more profit.');
  });

  test('the frontier sentence measures the extra risk at the same past return', () => {
    expect(frontierReading(improved.frontier)).toContain('about 14.0%: 6.0 percentage points less ups and downs');
  });

  test('a business type keeps its colour in both donuts; beyond six, the rest are "Other"', () => {
    const before = [{ sector: 'Banking', weight: 0.7 }, { sector: 'Power', weight: 0.3 }];
    const { colour } = sectorColours(before, [{ sector: 'Power', weight: 0.6 }, { sector: 'Banking', weight: 0.4 }]);
    expect(colour).toEqual({ Banking: chartColors.categorical[0], Power: chartColors.categorical[1] });
    const many = Array.from({ length: 8 }, (_, i) => ({ sector: `S${i}`, weight: (8 - i) / 36 }));
    const c = sectorColours(many, many).colour;
    expect(Object.values(c).filter(Boolean)).toHaveLength(5);
    expect(c.S7).toBeNull();
  });
});

describe('improving a saved portfolio: the page', () => {
  const open = (route) => renderWithProviders(
    <Routes><Route path="/portfolios/new" element={<OptimizerPage />} /><Route path="/portfolios/:id" element={<p>Saved page</p>} /></Routes>, { route });

  const ready = () => screen.findByText('What to change, and why');

  test('the answer comes by itself: what to change, why, the new portfolio, and saving; the rest is closed', async () => {
    const user = userEvent.setup();
    open('/portfolios/new?saved=p1');
    await ready();
    expect(screen.getByLabelText('Which portfolio?')).toHaveValue('p1');
    expect(portfolioService.improve).toHaveBeenCalledWith('p1', { goal: 'balanced_risk', maxStock: 0.7, maxSector: 1, extra: 0, add: [], drop: [] });
    const [sell, buy] = within(screen.getByRole('list', { name: 'Changes to make' })).getAllByRole('listitem');
    expect(sell).toHaveTextContent(/^SELLAaa Bank · 30 shares ?you get about ₹30,000Why: 70% of your money/);
    expect(buy).toHaveTextContent(/^BUYBbb Power · 300 shares ?you pay about ₹30,000Why: /);
    const side = (name) => within(screen.getByRole('list', { name })).getAllByRole('listitem').map((li) => li.textContent);
    expect(side('Your portfolio now, company by company')).toEqual(['Aaa Bank70 shares · ₹70,00070%', 'Bbb Power299 shares · ₹29,90030%']);
    expect(side('Better portfolio, company by company')).toEqual(['Aaa Bank40 shares · ₹40,00040%', 'Bbb Power599 shares · ₹59,90060%']);
    expect(screen.getByRole('img', { name: 'Better portfolio: Aaa Bank 40%, Bbb Power 60%' })).toBeInTheDocument();
    expect(screen.getByText('Biggest slice: Aaa Bank, 70%. If its price falls by 10%, you lose about ₹7,000.')).toBeInTheDocument();
    expect(screen.queryByText(/These are shares chosen today/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /More details/ }));
    await user.click(screen.getByRole('button', { name: /became in the past/ }));
    expect(screen.getByText(/These are shares chosen today, looked at backwards/)).toBeInTheDocument();
    expect(screen.getAllByText('Not enough history').length).toBeGreaterThan(0); // 5 years: shown as missing, never as a number
  });

  test('the circles: added money only in the better one, a new company appears there, a sold one is gone', async () => {
    portfolioService.improve.mockResolvedValue({ data: { ...improved, total: 150000, extra: 50000, after: { ...improved.after, holdings: [{ symbol: 'BBB', name: 'Bbb Power', shares: 299, price: 100, value: 29900 }, { symbol: 'CCC', name: 'Ccc Bank', shares: 12, price: 10000, value: 120000 }] } }, meta: {} });
    open('/portfolios/new?saved=p1');
    await ready();
    expect(screen.getByRole('img', { name: 'Your portfolio now: Aaa Bank 70%, Bbb Power 30%' })).toHaveTextContent('₹1,00,000');
    expect(screen.getByRole('img', { name: 'Better portfolio: Ccc Bank 80%, Bbb Power 20%' })).toHaveTextContent('₹1,50,000');
    expect(screen.getByText(/includes the ₹50,000 you chose to add/)).toBeInTheDocument();
  });

  test('slices add up to exactly 100; only a large uninvested amount is a slice; every company keeps its colour', () => {
    expect(wholePercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholePercents([33.6, 33.6, 32.8]).reduce((a, b) => a + b)).toBe(100);
    const h = (symbol, value) => ({ symbol, name: `${symbol} Limited`, value });
    const look = companyColours([h('A', 60), h('B', 40)], [h('B', 70), h('A', 30)]);
    expect(look.order).toEqual(['B', 'A']);
    expect(new Set(Object.values(look.colour)).size).toBe(2);
    expect(slicesOf({ holdings: [h('A', 600), h('B', 390)], cash: 10, ...look }).map((x) => [x.label, x.percent])).toEqual([['B', 39], ['A', 61]]);
    expect(slicesOf({ holdings: [h('A', 600), h('B', 300)], cash: 100, ...look }).map((x) => [x.label, x.percent])).toEqual([['B', 30], ['A', 60], ['Not invested', 10]]);
  });

  test('the starting limit leaves room to choose: few companies, higher limit', () => {
    for (let n = 2; n <= 40; n += 1) expect(n * startLimits(n).maxStock, `${n} companies`).toBeGreaterThanOrEqual(1.25 - 1e-9);
    expect(startLimits(3)).toEqual({ maxStock: 0.5, maxSector: 0.6 });
  });

  test('a lower ESG score is said on the page', async () => {
    portfolioService.improve.mockResolvedValue({ data: { ...improved, after: { ...improved.after, facts: { ...improved.after.facts, esgScore: 47 } } }, meta: {} });
    open('/portfolios/new?saved=p1');
    expect(await screen.findByText(/the ESG score goes down a little, from 50 to 47/)).toBeInTheDocument();
  });

  test('without a choice, someone with a saved portfolio starts at improving it', async () => {
    open('/portfolios/new');
    await ready();
    expect(screen.getByRole('tab', { name: 'Improve my portfolio' })).toHaveAttribute('aria-selected', 'true');
  });

  test('another goal gives a new answer; options are used only after pressing the button', async () => {
    const user = userEvent.setup();
    open('/portfolios/new?saved=p1');
    await ready();
    await user.click(screen.getByRole('radio', { name: 'Make it calmer' }));
    await waitFor(() => expect(portfolioService.improve).toHaveBeenLastCalledWith('p1', expect.objectContaining({ goal: 'min_risk' })));
    await user.click(screen.getByRole('button', { name: /More options/ }));
    const n = portfolioService.improve.mock.calls.length;
    await user.selectOptions(screen.getByLabelText(/Most in one company/), '0.1');
    expect(portfolioService.improve).toHaveBeenCalledTimes(n);
    await user.click(screen.getByRole('button', { name: 'Use these options' }));
    await waitFor(() => expect(portfolioService.improve).toHaveBeenLastCalledWith('p1', expect.objectContaining({ goal: 'min_risk', maxStock: 0.1 })));
    await user.click(screen.getByRole('radio', { name: 'Follow past winners' }));
    expect(screen.getByText(/In the 2018–2026 test it was not clearly better than an equal split/)).toBeInTheDocument();
  });

  test('a slow older answer never replaces a newer one', async () => {
    const user = userEvent.setup();
    let old;
    portfolioService.improve.mockReturnValueOnce(new Promise((r) => { old = r; }));
    open('/portfolios/new?saved=p1');
    await user.click(await screen.findByRole('radio', { name: 'Make it greener' }));
    await ready();
    old({ data: { ...improved, trades: [] }, meta: {} });
    await waitFor(() => expect(screen.getByText('What to change, and why')).toBeInTheDocument());
    expect(screen.queryByText(/already fine/)).not.toBeInTheDocument();
  });

  test('a swap reruns with that change, and it can be undone', async () => {
    const user = userEvent.setup();
    open('/portfolios/new?saved=p1');
    await ready();
    await user.click(screen.getByRole('button', { name: /More details/ }));
    await user.click(screen.getByRole('button', { name: /^Swap a share/ }));
    await user.click(screen.getByRole('button', { name: /Ccc Bank/ }));
    await waitFor(() => expect(portfolioService.improve).toHaveBeenLastCalledWith('p1', expect.objectContaining({ add: ['CCC'], drop: ['AAA'] })));
    await user.click(await screen.findByRole('button', { name: /Undo swaps/ }));
    await waitFor(() => expect(portfolioService.improve).toHaveBeenLastCalledWith('p1', expect.objectContaining({ add: [], drop: [] })));
  });

  test('save as new: one press, the old one is not touched', async () => {
    const user = userEvent.setup();
    portfolioService.create.mockResolvedValue({ data: { _id: 'n1' }, meta: {} });
    open('/portfolios/new?saved=p1');
    await user.click(await screen.findByRole('button', { name: 'Save as new portfolio' }));
    expect(portfolioService.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'My first (improved)', cash: 100, holdings: [{ symbol: 'AAA', shares: 40 }, { symbol: 'BBB', shares: 599 }] }));
    expect(portfolioService.update).not.toHaveBeenCalled();
    expect(await screen.findByText('Saved page')).toBeInTheDocument();
  });

  test('replacing asks first, then saves and opens the portfolio', async () => {
    const user = userEvent.setup();
    portfolioService.update.mockResolvedValue({ data: {}, meta: {} });
    open('/portfolios/new?saved=p1');
    await user.click(await screen.findByRole('button', { name: /^Replace “My first”/ }));
    expect(portfolioService.update).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Yes, replace' }));
    expect(portfolioService.update).toHaveBeenCalledWith('p1', { holdings: [{ symbol: 'AAA', shares: 40 }, { symbol: 'BBB', shares: 599 }], cash: 100 });
    expect(await screen.findByText('Saved page')).toBeInTheDocument();
  });

  test('with nothing saved, it says how to get a portfolio first', async () => {
    portfolioService.list.mockResolvedValue({ data: { portfolios: [], max: 20 }, meta: {} });
    open('/portfolios/new?mode=improve');
    expect(await screen.findByText('No saved portfolios yet')).toBeInTheDocument();
    expect(portfolioService.improve).not.toHaveBeenCalled();
  });

  test('a saved portfolio links to its improvement', async () => {
    portfolioService.get.mockResolvedValue({ data: { _id: 'p1', name: 'My first', source: 'manual', method: null, startedOn: '2026-11-02', cash: 0, valueAtStart: 1000, valueNow: 1000, change: 0, holdings: [], track: null }, meta: {} });
    renderWithProviders(<Routes><Route path="/portfolios/:id" element={<PortfolioDetailPage />} /></Routes>, { route: '/portfolios/p1' });
    expect(await screen.findByRole('link', { name: 'Improve this portfolio' })).toHaveAttribute('href', '/portfolios/new?saved=p1');
  });
});
