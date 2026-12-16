import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import EsgCompanyCard from '../components/esg/EsgCompanyCard.jsx';
import FinancialHealthCard from '../components/fundamentals/FinancialHealthCard.jsx';
import {
  componentWord, coverageReading, esgScoreReading, financialQualityReading, reliabilityReading, scoreBand,
} from '../content/readings.js';
import EsgRankingsPage from '../pages/Esg/EsgRankingsPage.jsx';
import { esgService } from '../services/esg.service.js';
import { stockService } from '../services/stock.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/esg.service.js', () => ({ esgService: { rankings: vi.fn(), company: vi.fn(), methodology: vi.fn(), reliability: vi.fn() } }));
vi.mock('../services/stock.service.js', () => ({ stockService: { financials: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

// Synthetic fixtures (shapes match the API), not company data.
const methodology = {
  data: { esg: { version: 'esg-v1.1', status: 'Experimental.', pillarWeights: { E: 0.35, S: 0.3, G: 0.35 },
    indicators: [{ key: 'ghgIntensity', pillar: 'E', weight: 1, label: 'Greenhouse-gas emissions per ₹ crore', unit: 'tCO2e per ₹ crore', plain: 'Lower is better.' }],
    rawFields: { energyTotal: { unit: 'GJ', label: 'Total energy used' } } } },
  meta: {},
};
const emptyCoverage = { universe: 146, withData: 0, rated: 0, reportsLoaded: 0 };

describe('Phase 3 readings', () => {
  test('score bands and component words', () => {
    expect(scoreBand(75)).toMatch(/well above/);
    expect(scoreBand(50)).toMatch(/about average/);
    expect(componentWord(0.9)).toBe('better than most peers');
    expect(componentWord(-0.8)).toBe('weaker than most peers');
  });

  test('financial health sentence names the strongest and weakest side', () => {
    const s = financialQualityReading({ score: 67.8, components: { profitability: 1.2, stability: 0.3, growth: -0.6, valuation: 0.1 } });
    expect(s).toBe('Financial health is 68 out of 100: a little above average for similar companies. Its strongest side is profit; its weakest is growth.');
  });

  test('ESG, reliability and coverage sentences', () => {
    const latest = { rated: true, esgScore: 61.4, fiscalYear: 'FY25', rank: 3, rankOf: 30,
      pillars: { E: { adjusted: 55 }, S: { adjusted: 72 }, G: { adjusted: 58 } } };
    expect(esgScoreReading(latest)).toBe('ESG score 61 out of 100 for FY25: a little above average for similar companies. Its strongest part is people (S 72). Rank 3 of 30 companies with data.');
    expect(esgScoreReading({ rated: false, fiscalYear: 'FY25', completeness: 0.2 })).toMatch(/Not rated for FY25: the company reported 20%/);
    expect(reliabilityReading({ reliabilityScore: 44, band: 'Low', issues: [{ severity: 'warning' }, { severity: 'info' }] }))
      .toBe('Data reliability 44 out of 100 (Low): treat these numbers with caution. 1 warning to check.');
    expect(coverageReading(emptyCoverage)).toMatch(/No company has ESG data loaded yet \(0 of 146\)/);
    expect(coverageReading({ universe: 146, withData: 30, rated: 28 })).toBe('30 of 146 companies have ESG data loaded; 28 reported enough to be rated.');
  });

  test('missing numbers give no sentence', () => {
    expect(financialQualityReading({ score: null })).toBeNull();
    expect(esgScoreReading(null)).toBeNull();
    expect(reliabilityReading({})).toBeNull();
    expect(coverageReading(undefined)).toBeNull();
  });
});

describe('ESG pages and cards', () => {
  test('rankings page shows an honest empty state and the methodology when no reports are loaded', async () => {
    esgService.rankings.mockResolvedValue({ data: { items: [], total: 0, page: 1, pages: 0, sectors: [], coverage: emptyCoverage }, meta: {} });
    esgService.methodology.mockResolvedValue(methodology);
    renderWithProviders(<EsgRankingsPage />);
    expect(await screen.findByText('No ESG reports have been loaded yet')).toBeInTheDocument();
    expect(screen.getByText(/ECONEX never invents ESG numbers/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^How the score is made/ }));
    expect(await screen.findByText('Greenhouse-gas emissions per ₹ crore')).toBeInTheDocument();
  });

  test('company card without data says so and shows no score', async () => {
    esgService.company.mockResolvedValue({ data: { company: { symbol: 'TCS' }, hasData: false, latest: null, reliability: null, history: [] }, meta: {} });
    esgService.methodology.mockResolvedValue(methodology);
    renderWithProviders(<EsgCompanyCard symbol="TCS" />);
    expect(await screen.findByText('No ESG report loaded for this company yet.')).toBeInTheDocument();
    expect(screen.queryByText(/\/ 100/)).not.toBeInTheDocument();
  });

  test('company card with data shows score, pillars, reliability and sources', async () => {
    esgService.company.mockResolvedValue({
      data: {
        company: { symbol: 'TCS' }, hasData: true,
        latest: { fiscalYear: 'FY25', rated: true, esgScore: 61.4, completeness: 0.9, confidence: 0.72, assurance: 'limited',
          periodEnd: '2025-03-31T00:00:00Z', revenueBasis: 'BRSR (as reported in the filing)', missingIndicators: [],
          excludedIndicators: ['waterIntensity'], reportingBoundary: 'Standalone basis',
          pillars: { E: { adjusted: 55, completeness: 1 }, S: { adjusted: 72, completeness: 0.8 }, G: { adjusted: 58, completeness: 1 } },
          indicatorScores: [{ key: 'ghgIntensity', pillar: 'E', percentile: 80, value: 1.5, peerGroup: 'sector:Information Technology' }] },
        reliability: { reliabilityScore: 81, band: 'High', issues: [] },
        reported: { raw: { energyTotal: 3600 }, sources: { energyTotal: { file: 'brsr.pdf', page: '41' } } },
        history: [],
      },
      meta: { methodologyVersion: 'esg-v1.1', source: 'BRSR', freshness: 'ANNUAL' },
    });
    esgService.methodology.mockResolvedValue(methodology);
    renderWithProviders(<EsgCompanyCard symbol="TCS" />);
    expect(await screen.findByText(/ESG score 61 out of 100 for FY25/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'People score 72 out of 100' })).toBeInTheDocument();
    expect(screen.getByText('Greenhouse-gas emissions per ₹ crore')).toBeInTheDocument();
    expect(screen.getByText('brsr.pdf · page 41')).toBeInTheDocument();
    expect(screen.getByText(/Data reliability 81 out of 100 \(High\)/)).toBeInTheDocument();
    expect(screen.getByText(/Left out until checked/)).toBeInTheDocument();
    expect(screen.getByText(/this company only \(standalone\)/)).toBeInTheDocument();
  });

  test('financial health card: score, years, “not meaningful” for financial firms, foreign-currency note', async () => {
    stockService.financials.mockResolvedValue({
      data: {
        symbol: 'HDFCBANK', currency: 'USD',
        financialQuality: { score: 49.6, components: { profitability: 0.1 }, peerGroups: { roe: 'sector:Banking' }, universeSize: 146,
          weights: { profitability: 0.35, stability: 0.3, growth: 0.2, valuation: 0.15 }, combinedZ: -0.01,
          inputs: { roe: { value: 0.089, z: -0.4, peerGroup: 'sector:Banking', peerMedian: 0.121, peerCount: 12, higherIsBetter: true } } },
        years: [
          { fiscalYear: 'FY26', periodEnd: '2026-03-31T00:00:00Z', isLatest: true, ratios: { roe: 0.089, debtToEquity: null },
            raw: { revenue: 2.5e12 }, notMeaningful: ['debtToEquity'], flags: [] },
          { fiscalYear: 'FY25', periodEnd: '2025-03-31T00:00:00Z', ratios: { roe: 0.093 }, raw: {}, notMeaningful: ['debtToEquity'], flags: [] },
        ],
      },
      meta: { source: 'ECONEX ratios', freshness: 'ANNUAL' },
    });
    renderWithProviders(<FinancialHealthCard symbol="HDFCBANK" />);
    expect(await screen.findByText(/Financial health is 50 out of 100/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'How this score is calculated' }));
    const roeRow = screen.getByRole('rowheader', { name: 'ROE' }).closest('tr');
    expect(roeRow).toHaveTextContent('8.9%');
    expect(roeRow).toHaveTextContent('12.1%');
    expect(roeRow).toHaveTextContent('Banking (12)');
    expect(roeRow).toHaveTextContent('−0.4');
    expect(screen.getByText(/Weighted result −0.01 steps/)).toBeInTheDocument();
    expect(screen.getByText(/reports its results in USD/)).toBeInTheDocument();
    expect(screen.getByText('Compared with other Banking companies.', { exact: false })).toBeInTheDocument();
  });

  test('financial health card handles a company with no statements', async () => {
    stockService.financials.mockRejectedValue({ status: 404, message: 'No financial statements stored' });
    renderWithProviders(<FinancialHealthCard symbol="NEW" />);
    await waitFor(() => expect(screen.getByText(/No yearly results stored/)).toBeInTheDocument());
  });
});
