import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import Change from '../components/market/Change.jsx';
import DashboardPage from '../pages/Dashboard/DashboardPage.jsx';
import StockExplorerPage from '../pages/Stocks/StockExplorerPage.jsx';
import { marketService } from '../services/market.service.js';
import { stockService } from '../services/stock.service.js';
import { formatIndianCompact, formatPct, formatPrice, formatRatioPct, formatRupee, formatRupeeCompact } from '../utils/format.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/market.service.js', () => ({ marketService: { overview: vi.fn() } }));
vi.mock('../services/stock.service.js', () => ({ stockService: { list: vi.fn() } }));

// Recharts' ResponsiveContainer needs ResizeObserver, which jsdom lacks.
beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
beforeEach(() => vi.clearAllMocks());

const authed = { auth: { user: { name: 'Asha Rao' }, status: 'authenticated', error: null, submitting: false } };
const mover = (symbol, changePct) => ({ symbol, name: `${symbol} Ltd`, last: 100, prevClose: 99, change: 1, changePct, volume: 2500000, sector: 'IT', sparkline: [1, 2, 3] });
const overview = {
  data: {
    indices: [{ symbol: '^NSEI', name: 'NIFTY 50', last: 25123.45, change: 50, changePct: 0.2 }],
    breadth: { advances: 80, declines: 60, unchanged: 5, total: 145, adRatio: 1.333 },
    volatility: { indiaVix: 13.4, indiaVixChangePct: -2.1, nifty20dRealizedVolPct: 11.2 },
    gainers: [mover('AAA', 4.5)], losers: [mover('ZZZ', -3.25)], mostActive: [],
    sectors: [{ sector: 'IT', avgChangePct: 1.2, advances: 5, declines: 1, count: 6 }],
  },
  meta: { source: 'Yahoo Finance (unofficial, delayed; research use)', asOf: '2026-12-11T10:09:06Z', freshness: 'EOD', scope: 'ECONEX universe (145/146 stocks quoted)' },
};

describe('formatters', () => {
  test('Indian grouping and compact units', () => {
    expect(formatPrice(123456.789)).toBe('1,23,456.79');
    expect(formatIndianCompact(2500000)).toBe('25 L');
    expect(formatIndianCompact(3.4e7)).toBe('3.4 Cr');
    expect(formatIndianCompact(1.95e13)).toBe('19.5 L Cr');
    // negatives: true minus sign, placed before the currency symbol
    expect(formatRupeeCompact(-2.46e10)).toBe('−₹2,460 Cr');
    expect(formatRupee(-6.68)).toBe('−₹6.68');
    expect(formatRatioPct(-0.019)).toBe('−1.9%');
    expect(formatPct(1.234)).toBe('+1.23%');
    expect(formatPct(-0.5)).toBe('−0.50%');
    expect(formatPct(null)).toBe('—');
  });
});

describe('Change', () => {
  test('encodes polarity with sign and accessible label, not colour alone', () => {
    render(<Change pct={-1.5} abs={-2} />);
    const el = screen.getByLabelText('down −1.50%');
    expect(el).toHaveTextContent('−2.00');
    expect(el).toHaveTextContent('(−1.50%)');
  });
});

describe('DashboardPage', () => {
  test('renders indices, movers, breadth and provenance from the API', async () => {
    marketService.overview.mockResolvedValue(overview);
    renderWithProviders(<DashboardPage />, { preloadedState: authed });
    expect(await screen.findByText('NIFTY 50')).toBeInTheDocument();
    expect(screen.getByText('25,123.45')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /AAA/ })).toHaveAttribute('href', '/stocks/AAA');
    expect(screen.getByText(/80 advancing/)).toBeInTheDocument();
    expect(screen.getAllByText(/End of day/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Yahoo Finance/).length).toBeGreaterThan(0);
  });

  test('shows an honest empty state when no data has been ingested', async () => {
    marketService.overview.mockRejectedValue({ code: 'DATA_NOT_READY', message: 'No market snapshot yet' });
    renderWithProviders(<DashboardPage />, { preloadedState: authed });
    expect(await screen.findByText(/has not been ingested yet/)).toBeInTheDocument();
    expect(screen.queryByText('NIFTY 50')).not.toBeInTheDocument();
  });
});

describe('StockExplorerPage', () => {
  const page = (items) => ({
    data: { items, total: items.length, page: 1, limit: 25, pages: 1, sectors: ['Banking', 'IT'] },
    meta: { source: 'Yahoo', freshness: 'EOD' },
  });

  test('lists stocks and re-queries when sorting and filtering', async () => {
    stockService.list.mockResolvedValue(page([{ ...mover('INFY', 1.1), marketCap: 7e12, tradedValue: 1e9 }]));
    renderWithProviders(<StockExplorerPage />, { preloadedState: authed });
    expect(await screen.findByRole('link', { name: /INFY/ })).toBeInTheDocument();
    expect(stockService.list).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'marketCap', order: 'desc', page: 1 }));

    await userEvent.click(screen.getByRole('button', { name: /change/i }));
    await waitFor(() => expect(stockService.list).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'changePct', order: 'desc' })));

    await userEvent.selectOptions(screen.getByLabelText(/filter by sector/i), 'Banking');
    await waitFor(() => expect(stockService.list).toHaveBeenLastCalledWith(expect.objectContaining({ sector: 'Banking' })));
  });

  test('empty result shows an empty state', async () => {
    stockService.list.mockResolvedValue(page([]));
    renderWithProviders(<StockExplorerPage />, { preloadedState: authed });
    expect(await screen.findByText(/No stocks match/)).toBeInTheDocument();
    expect(within(document.body).queryByRole('table')).not.toBeInTheDocument();
  });
});
