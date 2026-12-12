import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import FinancialStatements from '../components/company/FinancialStatements.jsx';
import KeyPoints from '../components/company/KeyPoints.jsx';
import KeyRatios from '../components/company/KeyRatios.jsx';
import PeerTable from '../components/company/PeerTable.jsx';
import PerformanceTiles from '../components/company/PerformanceTiles.jsx';
import PriceRanges from '../components/company/PriceRanges.jsx';
import RiskLevels from '../components/company/RiskLevels.jsx';
import ProsCons from '../components/company/ProsCons.jsx';
import Shareholding from '../components/company/Shareholding.jsx';
import { formatCell, moneyUnit } from '../components/company/format.js';
import { stockService } from '../services/stock.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/stock.service.js', () => ({ stockService: { profile: vi.fn(), peers: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

// Synthetic fixtures (shapes match the API), not company data. Money in rupees; 1 Cr = 1e7.
const CR = 1e7;
const year = (end, latest, extra = {}) => ({
  fiscalYear: `FY${end.slice(2, 4)}`, periodEnd: `${end}-03-31T00:00:00Z`, isLatest: latest,
  ratios: { roe: 0.2, roce: 0.18 },
  tables: {
    pl: { layout: 'standard', sales: 1000 * CR, expenses: 850 * CR, operatingProfit: 150 * CR, opm: 0.15, netProfit: 100 * CR, eps: 12.5 },
    bs: { equityCapital: 10 * CR, reserves: 490 * CR, total: 900 * CR },
    cf: { operating: 140 * CR, freeCashFlow: 60 * CR },
    efficiency: { debtorDays: 20, cashConversionCycle: 24 },
  },
  ...extra,
});
const q = (iso, sales) => ({ periodEnd: `${iso}T00:00:00Z`, pl: { layout: 'standard', sales: sales * CR } });

describe('company page pieces', () => {
  test('money units: ₹ crore for INR, millions for other currencies', () => {
    expect(formatCell(123456 * CR, 'money', moneyUnit('INR'))).toBe('1,23,456');
    expect(formatCell(-5 * 1e6, 'money', moneyUnit('USD'))).toBe('−5');
    expect(formatCell(null, 'money', moneyUnit('INR'))).toBe('—');
  });

  test('statements: periods oldest → newest, TTM column, formulas on every row', () => {
    const fin = {
      currency: 'INR',
      years: [
        year('2026', true, { ttm: { from: '2025-07-01', to: '2026-06-30', sales: 1100 * CR } }),
        year('2025', false),
      ],
      quarters: [q('2026-06-30', 280), q('2026-03-31', 270)],
    };
    renderWithProviders(<FinancialStatements fin={fin} meta={{}} performance={null} />);
    const pl = screen.getByRole('table', { name: 'Profit and loss' });
    const headers = within(pl).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers.slice(1)).toEqual(['Mar 2025', 'Mar 2026', 'TTMto Jun 2026']);
    const salesRow = within(pl).getByRole('rowheader', { name: /^Sales/ }).closest('tr');
    expect(salesRow).toHaveTextContent('1,000');
    expect(salesRow).toHaveTextContent('1,100');
    expect(within(pl).getByText('Sales − Expenses')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Quarterly results' })).toBeInTheDocument();
    expect(screen.queryByText(/Out of date/)).not.toBeInTheDocument();
    const quarterly = screen.getByRole('table', { name: 'Quarterly results' });
    expect(within(quarterly).queryByText('Interest')).not.toBeInTheDocument(); // no quarter has it: row left out
  });

  test('per-share rows are labelled in the reporting currency', () => {
    const fin = { currency: 'USD', years: [year('2026', true)], quarters: [] };
    renderWithProviders(<FinancialStatements fin={fin} meta={{}} performance={null} />);
    const pl = screen.getByRole('table', { name: 'Profit and loss' });
    expect(within(pl).getByText('EPS in USD')).toBeInTheDocument();
    expect(within(pl).queryByText('EPS in ₹')).not.toBeInTheDocument();
    expect(screen.getAllByText(/Figures in USD million/).length).toBeGreaterThan(0);
  });

  test('statements warn when quarters are older than the latest year, and show gaps', () => {
    const fin = { currency: 'INR', years: [year('2026', true)], quarters: [q('2025-06-30', 1), q('2025-12-31', 1)] };
    renderWithProviders(<FinancialStatements fin={fin} meta={{}} performance={null} />);
    expect(screen.getByText(/Out of date: the newest quarter we have \(Dec 2025\)/)).toBeInTheDocument();
    expect(screen.getByText(/Missing quarter\(s\) between Jun 2025 → Dec 2025/)).toBeInTheDocument();
  });

  test('key ratios show the basis of each number and “—” for not meaningful', () => {
    const summary = {
      marketCap: { value: 1000 * CR, basis: 'Price × shares' }, price: { value: 1234.5 },
      roce: { value: null, notMeaningful: true }, roe: { value: 0.123, basis: 'Net profit ÷ average equity' },
    };
    renderWithProviders(<KeyRatios summary={summary} />);
    expect(screen.getByText('₹1,000 Cr')).toBeInTheDocument();
    expect(screen.getByText('12.3%')).toBeInTheDocument();
    expect(screen.getByText('Net profit ÷ average equity')).toBeInTheDocument();
    expect(screen.getByText('Not meaningful for banks, lenders and insurers')).toBeInTheDocument();
  });

  test('pros & cons list each point with its rule, and say so when none apply', () => {
    const analysis = {
      rulesVersion: 'pc-v1.0',
      pros: [{ key: 'roe', text: 'Good ROE of 22% over 3 years', rule: '3-year average ROE ≥ 18%' }],
      cons: [],
    };
    renderWithProviders(<ProsCons analysis={analysis} />);
    expect(screen.getByText('Good ROE of 22% over 3 years')).toBeInTheDocument();
    expect(screen.getByText('3-year average ROE ≥ 18%')).toBeInTheDocument();
    expect(screen.getByText('None of the warning rules is met.')).toBeInTheDocument();
  });

  test('shareholding derives “public & others” and states the missing split honestly', () => {
    renderWithProviders(<Shareholding holders={{ insidersPct: 0.5, institutionsPct: 0.3, institutionsCount: 1200 }} asOf="2026-12-01T00:00:00Z" />);
    expect(screen.getByText('20.00%')).toBeInTheDocument();
    expect(screen.getByText(/does not have those filings yet/)).toBeInTheDocument();
  });

  test('peer table highlights the company itself and links the others', async () => {
    stockService.peers.mockResolvedValue({
      data: {
        sector: 'Energy',
        rows: [{ symbol: 'AAA', name: 'Alpha', isSelf: true, pe: 20 }, { symbol: 'BBB', name: 'Beta', isSelf: false, pe: 10 }],
        median: { pe: 15 },
      },
      meta: {},
    });
    renderWithProviders(<PeerTable symbol="AAA" />);
    expect(await screen.findByRole('link', { name: 'Beta' })).toHaveAttribute('href', '/stocks/BBB');
    expect(screen.queryByRole('link', { name: 'Alpha' })).not.toBeInTheDocument();
    expect(screen.getByText('Median: 2 companies')).toBeInTheDocument();
  });

  test('key points: segments and group counts; a company without BRSR gets a clear message', async () => {
    HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true; };
    HTMLDialogElement.prototype.close ??= function close() { this.open = false; };
    stockService.profile.mockResolvedValue({
      data: {
        symbol: 'AAA', fiscalYear: 'FY26', reportingBoundary: 'Standalone basis', raw: { employeesTotal: 5000 },
        profile: {
          activities: [{ activity: 'Manufacturing', description: 'Refining', shareOfTurnover: 0.9 }],
          group: [
            { name: 'Sub One', category: 'Subsidiary', shareHeld: 1 },
            { name: 'Sub Two', category: 'Subsidiary', shareHeld: 0.6 },
            { name: 'JV One', category: 'Joint Venture', shareHeld: 0.5 },
          ],
        },
      },
      meta: {},
    });
    const { unmount } = renderWithProviders(<KeyPoints symbol="AAA" name="Alpha" open onClose={() => {}} />);
    expect(await screen.findByText('Refining')).toBeInTheDocument();
    const counts = screen.getByText('Subsidiaries').closest('dl');
    expect(within(counts).getByText('Wholly owned').nextSibling).toHaveTextContent('1');
    expect(within(counts).getByText('Joint ventures').nextSibling).toHaveTextContent('1');
    fireEvent.click(screen.getByText('See all 3 group companies'));
    fireEvent.change(screen.getByLabelText('Search group companies'), { target: { value: 'jv' } });
    const list = within(screen.getByLabelText('Search group companies').parentElement.querySelector('ul'));
    expect(list.getByText('JV One')).toBeInTheDocument();
    expect(list.queryByText('Sub Two')).not.toBeInTheDocument();
    unmount();

    stockService.profile.mockRejectedValue({ status: 404, message: 'No BRSR report loaded' });
    renderWithProviders(<KeyPoints symbol="NEW" name="New Co" open onClose={() => {}} />);
    expect(await screen.findByText(/No BRSR report is loaded for this company yet/)).toBeInTheDocument();
  });

  test('price ranges: today, past periods with dates, and short history says so', () => {
    const ranges = {
      '1W': { low: 90, lowDate: '2026-12-08', high: 110, highDate: '2026-12-10' },
      '3Y': null,
      ALL: { low: 20, lowDate: '2017-01-23', high: 150, highDate: '2026-01-05' },
    };
    renderWithProviders(<PriceRanges ranges={ranges} quote={{ last: 100, dayLow: 98, dayHigh: 102 }} />);
    expect(screen.getByText('₹98.00')).toBeInTheDocument();
    expect(screen.getByText('10 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('−9.1%')).toBeInTheDocument();           // 100 vs 110
    expect(screen.getByText('−33.3%')).toBeInTheDocument();          // 100 vs 150
    expect(screen.getAllByText('Not enough price history for this period.').length).toBeGreaterThan(0);
  });

  test('risk & levels: distances from today and missing values as dashes', () => {
    const risk = { realizedVol1yPct: 24.2, realizedVol20dPct: 30, atr14: 29.34, atr14Pct: 2.3, maxDrawdown1yPct: -27.3, currentDrawdownPct: null };
    renderWithProviders(<RiskLevels risk={risk} levels={{ support: [95], resistance: [], method: 'swing points' }} now={100} />);
    expect(screen.getByText('24.2%')).toBeInTheDocument();
    expect(screen.getByText('Bumpier than its 1-year normal')).toBeInTheDocument();
    expect(screen.getByText('−5.0% from today')).toBeInTheDocument();
    expect(screen.getByText('None found in the last 120 trading days.')).toBeInTheDocument();
    expect(screen.getByText('−27.3%')).toBeInTheDocument();
  });

  test('performance tiles: return, CAGR for a year or more, and ₹10,000 example', () => {
    renderWithProviders(<PerformanceTiles performance={{
      '1M': { returnPct: -3.8, annualizedPct: null, from: '2026-11-11' },
      '3Y': { returnPct: 33.1, annualizedPct: 10, from: '2023-12-11' },
      '5Y': { returnPct: null, annualizedPct: null, from: null },
    }} />);
    expect(screen.getByText('▼ −3.8%')).toBeInTheDocument();
    expect(screen.getByText('+10.0% a year')).toBeInTheDocument();
    expect(screen.getByText('₹13,310')).toBeInTheDocument();
    expect(screen.getByText(/Not shown \(price history too short\): 5 years/)).toBeInTheDocument();
  });
});
