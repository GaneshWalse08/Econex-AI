import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import BenchmarkChart from '../components/company/BenchmarkChart.jsx';
import IndicatorValues from '../components/company/IndicatorValues.jsx';
import WatchlistButton from '../components/company/WatchlistButton.jsx';
import EsgComparePage from '../pages/Esg/EsgComparePage.jsx';
import EsgMethodsPage from '../pages/Esg/EsgMethodsPage.jsx';
import EsgSectorsPage from '../pages/Esg/EsgSectorsPage.jsx';
import StockExplorerPage from '../pages/Stocks/StockExplorerPage.jsx';
import WatchlistPage from '../pages/Watchlist/WatchlistPage.jsx';
import { navGroups } from '../routes/navigation.js';
import { esgService } from '../services/esg.service.js';
import { stockService } from '../services/stock.service.js';
import { watchlistService } from '../services/watchlist.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/watchlist.service.js', () => ({ watchlistService: { list: vi.fn(), add: vi.fn(), remove: vi.fn() } }));
vi.mock('../services/stock.service.js', () => ({ stockService: { list: vi.fn() } }));
vi.mock('../services/esg.service.js', () => ({ esgService: { methods: vi.fn(), methodology: vi.fn(), sectors: vi.fn(), compare: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

// Synthetic fixtures (shapes match the API), not company data.
const list = (symbols) => ({ data: { max: 50, items: symbols.map((s) => ({ symbol: s, addedAt: '2026-12-10T00:00:00Z',
  quote: { name: `${s} Ltd`, last: 100, changePct: 1.5, fiftyTwoWeekLow: 80, fiftyTwoWeekHigh: 120 } })) }, meta: {} });

describe('navigation follows the 10 modules', () => {
  test('every module 1–10 appears; no out-of-scope placeholders remain', () => {
    const items = navGroups.flatMap((g) => g.items);
    const modules = new Set(items.map((i) => i.module));
    for (let m = 1; m <= 10; m += 1) expect(modules.has(`M${m}`), `M${m}`).toBe(true);
    for (const gone of ['/macro', '/retirement', '/simulator', '/rebalancing', '/esg/controversies', '/forecasting']) {
      expect(items.find((i) => i.path === gone), gone).toBeUndefined();
    }
  });
});

describe('watchlist', () => {
  test('button adds and removes the stock', async () => {
    watchlistService.list.mockResolvedValue(list([]));
    watchlistService.add.mockResolvedValue(list(['INFY']));
    watchlistService.remove.mockResolvedValue(list([]));
    renderWithProviders(<WatchlistButton symbol="INFY" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Add to watchlist' }));
    expect(watchlistService.add).toHaveBeenCalledWith('INFY');
    await userEvent.click(await screen.findByRole('button', { name: 'Remove from watchlist' }));
    expect(watchlistService.remove).toHaveBeenCalledWith('INFY');
  });

  test('page lists stocks with quotes, removes, and has an honest empty state', async () => {
    watchlistService.list.mockResolvedValue(list(['INFY', 'TCS']));
    watchlistService.remove.mockResolvedValue(list(['TCS']));
    renderWithProviders(<WatchlistPage />);
    const table = await screen.findByRole('table', { name: 'My watchlist' });
    expect(within(table).getByText('INFY')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove INFY from watchlist' }));
    await waitFor(() => expect(screen.queryByText('INFY')).not.toBeInTheDocument());
  });

  test('page search box finds a stock and adds it', async () => {
    watchlistService.list.mockResolvedValue(list([]));
    watchlistService.add.mockResolvedValue(list(['TCS']));
    stockService.list.mockResolvedValue({ data: { items: [{ symbol: 'TCS', name: 'Tata Consultancy' }] }, meta: {} });
    renderWithProviders(<WatchlistPage />);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Search a company to add' }), 'tata');
    await userEvent.click(await screen.findByRole('button', { name: 'Add TCS' }));
    expect(watchlistService.add).toHaveBeenCalledWith('TCS');
    expect(await screen.findByRole('table', { name: 'My watchlist' })).toHaveTextContent('TCS');
  });

  test('stock explorer star adds a row to the watchlist', async () => {
    watchlistService.list.mockResolvedValue(list([]));
    watchlistService.add.mockResolvedValue(list(['INFY']));
    stockService.list.mockResolvedValue({ data: { items: [{ symbol: 'INFY', name: 'Infosys', sector: 'IT', last: 100 }], total: 1, page: 1, pages: 1, sectors: [] }, meta: {} });
    renderWithProviders(<StockExplorerPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Add INFY to watchlist' }));
    expect(watchlistService.add).toHaveBeenCalledWith('INFY');
    expect(await screen.findByRole('button', { name: 'Remove INFY from watchlist' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('empty watchlist explains how to add', async () => {
    watchlistService.list.mockResolvedValue(list([]));
    renderWithProviders(<WatchlistPage />);
    expect(await screen.findByText('Your watchlist is empty')).toBeInTheDocument();
  });
});

describe('stock page additions', () => {
  test('benchmark legend shows each line and its change', () => {
    renderWithProviders(<BenchmarkChart data={{
      lines: [{ symbol: 'INFY', name: 'Infosys', role: 'stock', changePct: 12.5 }, { symbol: '^NSEI', name: 'NIFTY 50', role: 'market', changePct: -3 }],
      points: [{ date: '2026-01-01', INFY: 100, '^NSEI': 100 }, { date: '2026-06-01', INFY: 112.5, '^NSEI': 97 }],
    }} />);
    expect(screen.getByText('Whole market:')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Infosys \+12\.5%.*NIFTY 50 −3/ })).toBeInTheDocument();
  });

  test('indicator values table includes momentum and historical volatility, and says when history is short', () => {
    renderWithProviders(<IndicatorValues close={110} risk={{ realizedVol20dPct: 18.2, realizedVol1yPct: 22.4 }}
      latest={{ sma20: 100, sma50: null, roc20: 4.2, rsi14: 55 }} />);
    const row = (n) => screen.getByText(n).closest('tr');
    expect(row('Momentum (20-day)')).toHaveTextContent('+4.2%');
    expect(row('Historical volatility')).toHaveTextContent('18.2% / 22.4%');
    expect(row('SMA 50')).toHaveTextContent('not enough history');
    expect(row('SMA 20')).toHaveTextContent('+10.0% vs price');
  });
});

describe('ESG pages', () => {
  test('methods page shows agreement, PCA weights and the selection reason', async () => {
    esgService.methodology.mockResolvedValue({ data: { esg: { indicators: [{ key: 'ghgIntensity', label: 'GHG per ₹ crore' }] } }, meta: {} });
    esgService.methods.mockResolvedValue({ data: {
      reportingCycle: 'FY26', ratedCompanies: 20, selected: 'weighted', selectionReason: 'Configured weights stay in production.',
      agreement: [{ a: 'weighted', b: 'equal', spearman: 0.97, top10Overlap: 8, meanRankShift: 2.1 }],
      methods: {
        weighted: { pillarWeights: { E: 0.35, S: 0.3, G: 0.35 }, indicatorWeights: { ghgIntensity: 0.1 } },
        equal: { pillarWeights: { E: 1 / 3, S: 1 / 3, G: 1 / 3 } },
        pca: { weights: { ghgIntensity: 0.2 }, used: ['ghgIntensity'], eigenvalues: [2.1, 0.9], explained: [0.7, 0.3], retained: 1,
          pillarShare: { E: 1 }, imputation: 'Missing set to 50.' },
      } }, meta: {} });
    renderWithProviders(<EsgMethodsPage />);
    expect(await screen.findByText('0.97')).toBeInTheDocument();
    expect(screen.getByText('8 of 10')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Weight of each item/ }));
    expect(await screen.findByText('GHG per ₹ crore')).toBeInTheDocument();
    expect(screen.getByText('Configured weights stay in production.')).toBeInTheDocument();
  });

  test('sectors page lists median and best company', async () => {
    esgService.sectors.mockResolvedValue({ data: { items: [{ sector: 'IT', companies: 3, rated: 2, median: 55, pillars: { E: 50, S: 60, G: 55 },
      best: { symbol: 'AAA', esgScore: 70 }, weakest: { symbol: 'BBB', esgScore: 40 } }] }, meta: {} });
    renderWithProviders(<EsgSectorsPage />);
    const row = (await screen.findByText('IT')).closest('tr');
    expect(row).toHaveTextContent('AAA 70');
    expect(row).toHaveTextContent('BBB 40');
  });

  test('compare page needs two companies, then shows them side by side with the trend', async () => {
    const co = (s, e1, e2) => ({ company: { symbol: s, name: `${s} Ltd` }, hasData: true,
      latest: { rated: true, esgScore: 60, fiscalYear: 'FY26', pillars: { E: { adjusted: e2 }, S: { adjusted: 50 }, G: { adjusted: 50 } }, completeness: 0.8 },
      history: [{ fiscalYear: 'FY26', pillars: { E: { adjusted: e2, completeness: 1 }, S: { adjusted: 50, completeness: 1 } } },
        { fiscalYear: 'FY25', basis: 'prior_year_column', pillars: { E: { adjusted: e1, completeness: 1 }, S: { adjusted: 48, completeness: 0.5 } } }] });
    esgService.compare.mockResolvedValue({ data: { companies: [co('AAA', 40, 46), co('BBB', 60, 55)] }, meta: {} });
    renderWithProviders(<EsgComparePage />, { route: '/esg/compare' });
    expect(screen.getByText('Add at least two companies')).toBeInTheDocument();
    const box = screen.getByRole('textbox', { name: 'Company symbol' });
    await userEvent.type(box, 'aaa');
    fireEvent.submit(box.closest('form'));
    await userEvent.type(box, 'BBB');
    fireEvent.submit(box.closest('form'));
    expect(await screen.findByRole('table', { name: 'ESG comparison' })).toBeInTheDocument();
    expect(esgService.compare).toHaveBeenCalledWith(['AAA', 'BBB']);
    expect(screen.getByText(/40 → 46/)).toBeInTheDocument();
    expect(screen.getByText(/60 → 55/)).toBeInTheDocument();
    expect(screen.getAllByText((_, el) => el.tagName === 'LI' && el.textContent.startsWith('S: not comparable'))).toHaveLength(2); // S: fewer items in the earlier year
  });
});
