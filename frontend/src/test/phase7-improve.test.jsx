import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { chartColors } from '../charts/theme.js';
import { sectorColours } from '../components/portfolio/ImproveParts.jsx';
import { EXPLAINERS, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import { frontierReading, improveReading } from '../content/portfolioReadings.js';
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
    for (const k of ['improvePick', 'improveVerdict', 'improveBeforeAfter', 'improveTrades', 'improveWeak', 'improveOutcomes', 'improveFrontier']) expect(EXPLAINERS[k]?.what, k).toBeTruthy();
    for (const k of ['efficientFrontier', 'turnover', 'hindsight', 'pastPeriods']) expect(GLOSSARY[k], k).toBeTruthy();
  });

  test('"What this means" says calmer, gives the trades and their cost, and calls the past hindsight', () => {
    const s = improveReading(improved).join(' ');
    expect(s).toContain('Today 2 shares are worth ₹99,900, plus ₹100 in cash. The largest, Aaa Bank, holds 70% of the money and carries 80% of the risk.');
    expect(s).toContain('would be calmer: ups and downs of 15.0% a year instead of 20.0%');
    expect(s).toContain('The ESG score would be 54.0 instead of 50.0.');
    expect(s).toContain('2 trades, selling about ₹30,000 and buying about ₹30,000, which would cost about ₹120');
    expect(s).toContain('today’s mix would have ended higher (₹1,68,000 against ₹1,40,000). That is hindsight');
    expect(s).toContain('1 share breaks a rule');
    expect(s).not.toMatch(/will earn|expected return|guarantee/i);
    expect(improveReading({ ...improved, trades: improved.trades.map((t) => ({ ...t, action: 'keep' })) }).join(' ')).toContain('already matches this goal');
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

  test('opens on the chosen portfolio, sends the goal and limits, and shows every section', async () => {
    const user = userEvent.setup();
    open('/portfolios/new?saved=p1');
    expect(await screen.findByRole('tab', { name: 'Improve a saved portfolio', selected: true })).toBeInTheDocument();
    expect(await screen.findByLabelText('Saved portfolio')).toHaveValue('p1');
    await user.click(screen.getByRole('button', { name: 'Analyse' }));
    expect(portfolioService.improve).toHaveBeenCalledWith('p1', { goal: 'balanced_risk', maxStock: 0.2, maxSector: 0.4, extra: 0, add: [], drop: [] });
    for (const t of ['What this means', 'Before and after', 'What to sell and buy', 'Shares to look at', 'Keep the result']) expect(await screen.findByText(t)).toBeInTheDocument();
    expect(screen.getAllByRole('row').find((r) => r.textContent.startsWith('Aaa Bank'))?.textContent).toContain('Sell 30');
    expect(screen.getByText(/These are shares chosen today, looked at backwards/)).toBeInTheDocument();
    expect(screen.getAllByText('Not enough history').length).toBeGreaterThan(0); // 5 years: shown as missing, never as a number
  });

  test('a suggested swap reruns with that change, and it can be undone', async () => {
    const user = userEvent.setup();
    open('/portfolios/new?saved=p1');
    await user.click(await screen.findByRole('button', { name: 'Analyse' }));
    await user.click(await screen.findByRole('button', { name: /Ccc Bank/ }));
    await waitFor(() => expect(portfolioService.improve).toHaveBeenLastCalledWith('p1', expect.objectContaining({ add: ['CCC'], drop: ['AAA'] })));
    await user.click(await screen.findByRole('button', { name: /Undo changes/ }));
    await waitFor(() => expect(portfolioService.improve).toHaveBeenLastCalledWith('p1', expect.objectContaining({ add: [], drop: [] })));
  });

  test('the return-chasing goal carries its warning', async () => {
    const user = userEvent.setup();
    open('/portfolios/new?mode=improve');
    await user.selectOptions(await screen.findByLabelText('Goal'), 'max_sharpe');
    expect(screen.getByText(/In the 2018–2026 test it was not clearly better than an equal split/)).toBeInTheDocument();
  });

  test('replacing the shares asks first, then saves and opens the portfolio', async () => {
    const user = userEvent.setup();
    portfolioService.update.mockResolvedValue({ data: {}, meta: {} });
    open('/portfolios/new?saved=p1');
    await user.click(await screen.findByRole('button', { name: 'Analyse' }));
    await user.click(await screen.findByRole('button', { name: /Replace the shares of/ }));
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
