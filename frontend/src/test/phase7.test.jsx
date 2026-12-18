import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { PastTest } from '../components/portfolio/PortfolioParts.jsx';
import { DRAFTS, GROUPS, riskWord } from '../content/drafts.js';
import { EXPLAINERS, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import { marketReading, METHODS, mixReading, pastReading } from '../content/portfolioReadings.js';
import MyPortfoliosPage from '../pages/Portfolios/MyPortfoliosPage.jsx';
import OptimizerPage from '../pages/Portfolios/OptimizerPage.jsx';
import PortfolioDetailPage from '../pages/Portfolios/PortfolioDetailPage.jsx';
import SuggestedPage from '../pages/Portfolios/SuggestedPage.jsx';
import { allNavItems, CURRENT_PHASE } from '../routes/navigation.js';
import { portfolioService } from '../services/portfolio.service.js';
import { investorService, recoService } from '../services/reco.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/portfolio.service.js', () => ({
  portfolioService: { optimize: vi.fn(), suggest: vi.fn(), drafts: vi.fn(), evaluation: vi.fn(), list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../services/reco.service.js', () => ({ investorService: { get: vi.fn() }, recoService: { list: vi.fn() } }));
vi.mock('../services/watchlist.service.js', () => ({ watchlistService: { list: vi.fn().mockResolvedValue({ data: { items: [] } }) } }));
vi.mock('../services/stock.service.js', () => ({ stockService: { list: vi.fn().mockResolvedValue({ data: { items: [] } }) } }));

// Made-up companies and numbers.
const facts = (vol, worst, esg) => ({ volatility: vol, worstFall: worst, esgScore: esg, esgCovered: 1, sectors: [{ sector: 'Banking', weight: 0.6 }, { sector: 'Power', weight: 0.4 }], riskShare: { AAA: 0.55, BBB: 0.45 } });
const mix = (method, label, sharesA, vol) => ({
  method, label, facts: facts(vol, -0.2, 55), cash: 150, invested: 99850, notBought: [],
  holdings: [{ symbol: 'AAA', name: 'Aaa Bank', shares: sharesA, price: 1000, value: 1000 * sharesA, weight: sharesA / 100 }, { symbol: 'BBB', name: 'Bbb Power', shares: 499, price: 100, value: 49900, weight: 0.499 }],
});
const built = {
  methods: { equal: mix('equal', 'Equal split', 50, 0.16), min_risk: mix('min_risk', 'Lowest risk', 30, 0.12), balanced_risk: mix('balanced_risk', 'Balanced risk', 45, 0.14), esg_tilt: { method: 'esg_tilt', label: 'ESG-tilted', error: 'ESG-tilted needs at least 2 stocks with an ESG score' } },
  stocks: ['AAA', 'BBB'], leftOut: ['NEW'], names: { NEW: 'New Listing' }, sectors: { AAA: 'Banking', BBB: 'Power' },
  limits: { maxStock: 0.5, maxSector: 0.6, keep: [], notes: ['With 2 stocks the limit per stock was raised from 20% to 50%, so all the money can be invested.'] },
  market: { from: '2025-12-09', to: '2026-12-16', days: 252, avgCorrelation: 0.2, marketVolatility: 0.2, marketVolatilityTypical: 0.14, marketSince: '2016-12-13' },
  pricesAsOf: '2026-12-16', generatedAt: 'x',
};
const evaluation = {
  methods: [
    { model: 'equal', results: { all: { perYear: 0.196, volatility: 0.176, returnPerRisk: 1.11, worstFall: -0.37 }, periods: [{ from: '2018-01-01', to: '2020-12-31', perYear: 0.13, volatility: 0.21 }], tradedPerYear: 0.75 } },
    { model: 'min_risk', results: { all: { perYear: 0.192, volatility: 0.127, returnPerRisk: 1.51, worstFall: -0.27 }, periods: [{ from: '2018-01-01', to: '2020-12-31', perYear: 0.26, volatility: 0.15 }], tradedPerYear: 3.8,
      vsEqual: { volatility: { diff: -0.05, ci95: [-0.06, -0.04] }, returnPerRisk: { diff: 0.4, p: 0.1, pHolm: 0.21 } } } },
    { model: 'nifty50', results: { all: { perYear: 0.105, volatility: 0.168, returnPerRisk: 0.62, worstFall: -0.38 }, periods: [{ from: '2018-01-01', to: '2020-12-31', perYear: 0.1, volatility: 0.21 }] } },
  ],
  info: { from: '2018-01-01', to: '2026-12-16' }, notes: ['Taxes are not included.'],
};
const saved = {
  _id: 'p1', name: 'My first', source: 'optimizer', method: 'min_risk', startedOn: '2026-11-02', cash: 100, valueAtStart: 2100, valueNow: 2210, change: 0.0524, updatedAt: 'u1',
  holdings: [{ symbol: 'AAA', name: 'Aaa Bank', shares: 10, priceAtStart: 110, price: 121, value: 1210, change: 0.1 }],
  track: { series: [{ date: '2026-11-02', value: 2100, nifty: 2100 }, { date: '2026-12-16', value: 2200, nifty: 2150 }], change: 0.0476, niftyChange: 0.0238, missing: [], latest: { date: '2026-12-16' } },
};

const rowText = (start) => screen.getAllByRole('row').find((r) => r.textContent.startsWith(start))?.textContent;

beforeEach(() => {
  vi.clearAllMocks();
  investorService.get.mockResolvedValue({ data: { profile: { amount: 100000 }, sectors: ['Banking', 'Power'] }, meta: {} });
  portfolioService.evaluation.mockResolvedValue({ data: evaluation, meta: {} });
  portfolioService.list.mockResolvedValue({ data: { portfolios: [], max: 20 }, meta: {} });
});

describe('Phase 7 wiring and words', () => {
  test('three pages in the menu, all built', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(7);
    const m9 = allNavItems.filter((i) => i.module === 'M9').map((i) => i.label);
    expect(m9).toEqual(['Portfolio Optimizer', 'Suggested Portfolios', 'My Portfolios']);
  });

  test('every page, card and term is explained', () => {
    for (const k of ['portfolioOptimizer', 'myPortfolios', 'suggestedPortfolios']) expect(PAGE_INTROS[k]?.summary, k).toBeTruthy();
    for (const k of ['portfolioCompare', 'portfolioHoldings', 'portfolioMarket', 'portfolioTests', 'portfolioTrack']) expect(EXPLAINERS[k]?.what, k).toBeTruthy();
    for (const k of ['upsAndDowns', 'worstFall', 'stockLimit', 'sectorLimit', 'wholeShares', 'riskShare', 'returnPerRisk', 'survivorship']) expect(GLOSSARY[k], k).toBeTruthy();
    for (const m of Object.values(METHODS)) expect(m.text).toBeTruthy();
  });

  test('market, mix and past test in plain words, with the survivorship warning', () => {
    expect(marketReading(built.market)).toMatch(/between 9 Dec 2025 and 16 Dec 2026 .*bumpier than usual\. These shares mostly moved independently/);
    expect(mixReading(built.methods.min_risk, 100000)).toBe('In a typical year this mix moved about 12% up or down. Its worst fall over the last 3 years was 20%: ₹1,00,000 would have dropped to about ₹80,000.');
    const past = pastReading(evaluation);
    expect(past).toMatch(/Lowest risk was clearly calmer than the equal split, with no clearly different return for its risk \(19\.2% a year against 19\.6%\)/);
    expect(past).toMatch(/Part of that gap is not real: the test only includes companies that are still listed today/);
  });
});

describe('Portfolio Optimizer page', () => {
  test('builds from the recommendations, compares the mixes, and saves the chosen one', async () => {
    recoService.list.mockResolvedValue({ data: { methods: { hybrid: [{ symbol: 'AAA', name: 'Aaa Bank' }, { symbol: 'BBB', name: 'Bbb Power' }] } }, meta: {} });
    portfolioService.optimize.mockResolvedValue({ data: built, meta: {} });
    portfolioService.create.mockResolvedValue({ data: { _id: 'new1' }, meta: {} });
    renderWithProviders(<Routes><Route path="/portfolios/new" element={<OptimizerPage />} /><Route path="/portfolios/:id" element={<p>Saved page</p>} /></Routes>, { route: '/portfolios/new' });
    const build = await screen.findByRole('button', { name: 'Build my portfolio' });
    expect(build).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'My recommendations' }));
    const chips = await screen.findByRole('list', { name: 'Chosen shares' });
    expect(within(chips).getAllByRole('listitem')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: /More options/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Aaa Bank' }));
    await userEvent.click(build);
    expect(portfolioService.optimize).toHaveBeenCalledWith({ symbols: ['AAA', 'BBB'], keep: ['AAA'], amount: 100000, maxStock: 0.7, maxSector: 1 });
    expect(await screen.findByText(/less than 12 months of prices: New Listing/)).toBeInTheDocument();
    expect(screen.queryByText(/limit per stock was raised/)).not.toBeInTheDocument(); // only for someone who chose a limit
    expect(screen.getByRole('radio', { name: 'Balanced' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Greener' })).toBeDisabled();
    expect(screen.getByText(/needs at least 2 stocks with an ESG score/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Calmest' }));
    const buy = within(screen.getByRole('table', { name: 'What to buy' })).getAllByRole('row');
    expect(buy.map((x) => x.textContent)).toContain('Aaa Bank38%₹30,00030 shares');
    await userEvent.click(screen.getByRole('button', { name: /More details/ }));
    await userEvent.click(screen.getByRole('button', { name: /Exact prices and risk/ }));
    expect(screen.getAllByRole('row').map((x) => x.textContent)).toContain('Aaa BankAAA · Banking30₹1,000.00₹30,00030.0%55%');
    await userEvent.click(screen.getByRole('button', { name: 'Save portfolio' }));
    await waitFor(() => expect(portfolioService.create).toHaveBeenCalledWith(expect.objectContaining({
      source: 'optimizer', method: 'min_risk', cash: 150, holdings: [{ symbol: 'AAA', shares: 30 }, { symbol: 'BBB', shares: 499 }],
    })));
    expect(await screen.findByText('Saved page')).toBeInTheDocument();
  });

  test('the past test shows its numbers and limits', async () => {
    renderWithProviders(<PastTest />);
    await screen.findByText(/ESG-tilted is not in this test/);
    expect(rowText('Lowest risk')).toBe('Lowest risk19.2%12.7%1.51−27.0%380%');
  });
});

describe('Suggested Portfolios page', () => {
  const draft = (kind, vol, past) => ({ kind, reason: `Rule of ${kind}.`, method: 'balanced_risk', fullFrom: 50000, facts: { volatility: vol, worstFall: -0.2, pastReturn: past, esgScore: 60.2, esgCovered: 1 },
    holdings: [['AAA', 'Aaa Bank Limited', 0.4], ['BBB', 'Bbb Power', 0.3], ['CCC', 'Ccc Steel', 0.2], ['DDD', 'Ddd Foods', 0.1]].map(([symbol, name, weight]) => ({ symbol, name, weight, sector: 'X' })) });
  const drafts = { drafts: [draft('past_winners', 0.2, 2.16), draft('greenest', 0.12, 0.39), draft('not_in_the_list', 0.1, 0)], marketVolatility: 0.15, pricesAsOf: '2026-12-16' };
  const show = () => renderWithProviders(<Routes><Route path="/portfolios/suggested" element={<SuggestedPage />} /><Route path="/portfolios/:id" element={<p>Saved page</p>} /></Routes>, { route: '/portfolios/suggested' });
  beforeEach(() => { portfolioService.drafts.mockResolvedValue({ data: drafts, meta: {} }); });

  test('a gallery of named portfolios, filtered by kind, with an honest note', async () => {
    show();
    expect(await screen.findByRole('button', { name: 'Open Greenest' })).toHaveTextContent('Aaa Bank, Bbb Power, Ccc Steel and 1 moreRiskLowESG score60Past 3 years+39%');
    expect(screen.getByRole('button', { name: 'Open Past winners' })).toHaveTextContent('RiskHigh');
    expect(screen.getByText(/picked today, after we know how they did\. It is not a promise/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Aiming for return' }));
    expect(screen.queryByRole('button', { name: 'Open Greenest' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Ready-made portfolios' })).getAllByRole('listitem')).toHaveLength(1);
  });

  test('open one, see its parts, enter an amount, see the money divided, save', async () => {
    portfolioService.suggest.mockResolvedValue({ data: { ...built, kind: 'past_winners', method: 'balanced_risk', reason: 'Rule.', tooDear: [{ symbol: 'NEW', price: 9000 }], profileUsed: null }, meta: {} });
    portfolioService.create.mockResolvedValue({ data: { _id: 'n1' }, meta: {} });
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Open Past winners' }));
    expect(screen.getByRole('img', { name: 'This portfolio: Aaa Bank 40%, Bbb Power 30%, Ccc Steel 20%, Ddd Foods 10%' })).toBeInTheDocument();
    expect(screen.getByText(/Shares that rose a lot can also fall a lot/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '₹50,000' }));
    await userEvent.click(screen.getByRole('button', { name: 'Divide my money' }));
    expect(portfolioService.suggest).toHaveBeenCalledWith({ kind: 'past_winners', amount: 50000, sectors: [] });
    expect(await screen.findByText('How your ₹50,000 is divided')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'What to buy' })).toHaveTextContent('Aaa Bank47%₹45,00045 shares');
    expect(screen.getByText(/one share costs too much: New Listing \(₹9,000\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save portfolio' }));
    expect(portfolioService.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Past winners', source: 'suggested', settings: expect.objectContaining({ amount: 50000, kind: 'past_winners' }) }));
    expect(await screen.findByText('Saved page')).toBeInTheDocument();
  });

  test('“Made for you” asks for a profile; own business types need a choice; back returns to the gallery', async () => {
    investorService.get.mockResolvedValue({ data: { profile: null, sectors: ['Banking', 'Power'] }, meta: {} });
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Open Made for you' }));
    expect(await screen.findByText('Answer a few questions first')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'All portfolios' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open Choose business types' }));
    expect(screen.getByRole('button', { name: 'Divide my money' })).toBeDisabled();
    await userEvent.click(await screen.findByText('Power'));
    portfolioService.suggest.mockResolvedValue({ data: { ...built, kind: 'sector', method: 'balanced_risk', reason: 'The best-ranked companies of Power.', profileUsed: null }, meta: {} });
    await userEvent.click(screen.getByRole('button', { name: 'Divide my money' }));
    expect(portfolioService.suggest).toHaveBeenCalledWith({ kind: 'sector', amount: 100000, sectors: ['Power'] });
    expect(await screen.findByText('The best-ranked companies of Power.')).toBeInTheDocument();
  });

  test('every portfolio has a name and a kind, and no text promises a return', () => {
    for (const [k, t] of Object.entries(DRAFTS)) {
      expect(GROUPS.map(([g]) => g), k).toContain(t.group);
      expect(`${t.title} ${t.plain} ${t.careful ?? ''}`, k).not.toMatch(/will (rise|earn|grow)|guarantee|best return|high returns/i);
    }
    expect(riskWord(0.15, null)).toBeNull();
  });
});

describe('My Portfolios', () => {
  test('lists saved portfolios with today’s value', async () => {
    portfolioService.list.mockResolvedValue({ data: { portfolios: [saved], max: 20 }, meta: {} });
    renderWithProviders(<MyPortfoliosPage />);
    const link = await screen.findByRole('link', { name: /My first/ });
    expect(link).toHaveAttribute('href', '/portfolios/p1');
    expect(within(link).getByText('₹2,210')).toBeInTheDocument();
    expect(within(link).getByText('+5.2% since saved')).toBeInTheDocument();
  });

  test('empty: points to the optimizer and suggestions; a portfolio can be entered by hand', async () => {
    portfolioService.list.mockResolvedValue({ data: { portfolios: [], max: 20 }, meta: {} });
    renderWithProviders(<MyPortfoliosPage />);
    expect(await screen.findByText('No saved portfolios yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Suggested Portfolios' })).toHaveAttribute('href', '/portfolios/suggested');
    await userEvent.click(screen.getByRole('button', { name: /Create a portfolio yourself/ }));
    expect(screen.getByRole('button', { name: 'Save portfolio' })).toBeDisabled();
  });

  test('a saved portfolio: chart against the NIFTY 50, and delete asks first', async () => {
    portfolioService.get.mockResolvedValue({ data: saved, meta: {} });
    portfolioService.remove.mockResolvedValue({ data: { portfolios: [] }, meta: {} });
    renderWithProviders(<Routes><Route path="/portfolios/:id" element={<PortfolioDetailPage />} /><Route path="/portfolios" element={<p>List page</p>} /></Routes>, { route: '/portfolios/p1' });
    expect(await screen.findByRole('heading', { name: 'My first' })).toBeInTheDocument();
    expect(screen.getByText(/your portfolio \+4\.8%, the NIFTY 50 \+2\.4%, so it did 2\.4% better than the market in this time\. That is a short time/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete this portfolio' }));
    expect(portfolioService.remove).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(portfolioService.remove).toHaveBeenCalledWith('p1');
    expect(await screen.findByText('List page')).toBeInTheDocument();
  });

  test('without its history the shares still show', async () => {
    portfolioService.get.mockResolvedValue({ data: { ...saved, track: null }, meta: { trackError: 'down' } });
    renderWithProviders(<Routes><Route path="/portfolios/:id" element={<PortfolioDetailPage />} /></Routes>, { route: '/portfolios/p1' });
    expect(await screen.findByText(/history could not be loaded right now/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aaa Bank' })).toBeInTheDocument();
  });
});
