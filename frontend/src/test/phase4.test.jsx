import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { EXPLAINERS, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import {
  beatsText, companyReading, driverText, factor, primaryScore, targetVerdict, typicalError, verdictReading,
} from '../content/mlReadings.js';
import EsgPredictionPage from '../pages/Esg/EsgPredictionPage.jsx';
import GreenwashingPage from '../pages/Greenwashing/GreenwashingPage.jsx';
import { greenwashingService, predictionService } from '../services/ml.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/ml.service.js', () => ({
  predictionService: { overview: vi.fn(), estimates: vi.fn(), company: vi.fn() },
  greenwashingService: { overview: vi.fn(), company: vi.fn(), check: vi.fn() },
}));
beforeEach(() => vi.clearAllMocks());

// Synthetic fixtures (shapes match the API), not company data.
const m = (model, label, mae, extra = {}) => ({
  model, label, isBaseline: model.endsWith('_median'), metrics: { mae: { mean: mae }, r2: { mean: 0.5 }, close: { mean: 0.4 } }, ...extra,
});
const energy = {
  target: 'energy', label: 'Total energy used', kind: 'log_amount', unit: 'GJ', n: 100, evaluation: '5-fold CV × 5',
  used: 'linear',
  models: [
    m('overall_median', 'Overall median', 0.9), m('sector_median', 'Sector median', 0.6),
    m('linear', 'Linear regression (ridge)', 0.5, { bestLearned: true, beatsBaselines: true, usedForEstimates: true,
      vsBaselines: { overall_median: { wilcoxonP: 0.0001, repeatsBetter: 5 }, sector_median: { wilcoxonP: 0.01, repeatsBetter: 5 } },
      importance: [{ feature: 'fixedAssetShare', label: 'Fixed assets ÷ total assets', maeIncrease: 0.4 }] }),
  ],
};
const score = {
  target: 'esgScore', label: 'ESG score', kind: 'score', unit: null, n: 100, evaluation: '5-fold CV × 5', used: 'overall_median',
  models: [
    m('overall_median', 'Overall median', 8, { usedForEstimates: true }), m('sector_median', 'Sector median', 9),
    m('random_forest', 'Random forest', 7.9, { bestLearned: true, beatsBaselines: false,
      vsBaselines: { overall_median: { wilcoxonP: 0.2, repeatsBetter: 3 }, sector_median: { wilcoxonP: 0.01, repeatsBetter: 5 } } }),
  ],
};

describe('Phase 4 readings', () => {
  test('footprint errors are shown as a factor, score errors in points', () => {
    expect(factor(0.30103)).toBe('×2');
    expect(typicalError('log_amount', 0.5)).toBe('off by ×3.2');
    expect(typicalError('score', 7.94)).toBe('±7.9 points');
    expect(typicalError('score', null)).toBe('—');
  });

  test('three honest verdicts', () => {
    expect(targetVerdict(energy).key).toBe('usable');
    expect(targetVerdict({ ...energy, used: 'sector_median' }).key).toBe('rough');
    expect(targetVerdict(score).key).toBe('not_predictable');
    expect(verdictReading(score)).toMatch(/No model beat giving every company the same middle value/);
    expect(verdictReading(energy)).toMatch(/won clearly/);
  });

  test('significance text uses the weaker of the two comparisons', () => {
    expect(beatsText(score.models[2])).toBe('No (p = 0.2; better in 3 of 5 rounds)');
    expect(beatsText(energy.models[2])).toBe('Yes (p = 0.01; better in 5 of 5 rounds)');
    expect(beatsText(energy.models[0])).toBe('Simple rule');
  });

  test('drivers and company sentences', () => {
    expect(driverText('log_amount', -0.30103)).toBe('pushes down (×0.5)');
    expect(driverText('score', 2.04)).toBe('+2 points');
    expect(companyReading({ claims: 4, sentencesScanned: 50, specific: 3, checks: { not_supported: 1 }, toReview: 2 }))
      .toBe('4 claims found in 50 environment-related sentences; 3 are specific (75%). 1 claim has figures that moved the other way. 2 worth a closer look.');
    expect(companyReading({ claims: 0, sentencesScanned: 12 })).toMatch(/No environmental claims/);
    expect(companyReading(null)).toBeNull();
  });

  test('primary score per task', () => {
    expect(primaryScore('claim_detection', { results: { test: { f1: { mean: 0.8 } } } })).toEqual({ label: 'F1 (test)', value: 0.8 });
    expect(primaryScore('evidence_retrieval', { results: { all: { ndcg10: 0.5 } } }).value).toBe(0.5);
  });

  test('every new page and card has a beginner explanation and every new term a definition', () => {
    for (const k of ['esgPrediction', 'greenwashing']) expect(PAGE_INTROS[k]?.summary, k).toBeTruthy();
    for (const k of ['m4Verdicts', 'm4Models', 'm4Importance', 'm4Estimates', 'm4Checks', 'gwCheck', 'gwCompanies', 'gwClaims', 'gwModels']) {
      expect(EXPLAINERS[k]?.what, k).toBeTruthy();
    }
    for (const k of ['mae', 'r2', 'baselineModel', 'crossValidation', 'wilcoxon', 'mcnemar', 'f1', 'ndcg', 'greenwashing', 'environmentalClaim', 'logScale', 'estimateRange']) {
      expect(GLOSSARY[k], k).toBeTruthy();
    }
  });
});

describe('ESG prediction page', () => {
  test('shows what is and is not predictable, and estimates with ranges', async () => {
    predictionService.overview.mockResolvedValue({ data: { targets: [energy, score], version: 'esgpred-test' }, meta: {} });
    predictionService.estimates.mockResolvedValue({
      data: {
        intervalLevel: 0.8,
        checks: { energy: [{ symbol: 'AAA', predicted: 200, actual: 100 }] },
        rows: [{ symbol: 'ZZZ', name: 'Zed Ltd', hasFiling: false, flags: [], estimates: {
          energy: { kind: 'estimate', predicted: 104000, low: 15200, high: 706000, method: 'Linear regression (ridge)',
            drivers: [{ feature: 'fixedAssetShare', label: 'Fixed assets ÷ total assets', points: -0.53 }] } },
        notEstimated: { esgScore: 'not predictable' } }],
      },
      meta: {},
    });
    renderWithProviders(<EsgPredictionPage />);
    expect(await screen.findByTestId('verdict-energy')).toHaveTextContent('Usable model estimate');
    expect(screen.getByTestId('verdict-esgScore')).toHaveTextContent('Not predictable');
    expect(await screen.findByText('≈ 1.04 L')).toBeInTheDocument();
    expect(screen.getByText('15.2 K – 7.06 L')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Zed Ltd'));
    expect(screen.getByText('pushes down (×0.3)')).toBeInTheDocument();
    expect(screen.getByText(/1 of 1 guesses were within ×2/)).toBeInTheDocument();
  });

  test('untrained models give an honest empty state', async () => {
    predictionService.overview.mockResolvedValue({ data: null, meta: { note: 'Module 4 models have not been trained yet.' } });
    predictionService.estimates.mockResolvedValue({ data: { rows: [], checks: {} }, meta: {} });
    renderWithProviders(<EsgPredictionPage />);
    expect(await screen.findByText('Module 4 models have not been trained yet.')).toBeInTheDocument();
  });
});

describe('Greenwashing page', () => {
  const claim = {
    text: 'We reduced our emissions by 12% versus FY22.', isClaim: true, claimProb: 0.97, gwProb: 0.2,
    specificity: { signals: { quantity: true, targetYear: false, baseline: true, assurance: false }, vague: false },
    checks: [{ metric: 'scope12', label: 'Scope 1 + 2 emissions', unit: 'tCO2e', previous: 100, current: 120, verdict: 'not_supported',
      note: 'The reported figures moved the other way from what the sentence describes.' }],
    evidence: [{ text: 'Scope 1 emissions were 120 tCO2e.', section: 'Details of greenhouse gas emissions' }],
    reviewReasons: ['figures moved the other way'], priority: 3, toReview: true,
  };
  const overview = {
    data: {
      companies: [{ symbol: 'AAA', name: 'Aaa Ltd', claims: 4, specific: 3, vague: 1, checks: { not_supported: 1 }, toReview: 2, sentencesScanned: 50 }],
      tasks: [{ task: 'claim_detection', label: 'Environmental-claim detection', evaluation: 'test split',
        significance: { test: 'exact McNemar', pValue: 0.0003 },
        models: [{ model: 'distilbert', label: 'DistilBERT (fine-tuned)', selected: true, results: { test: { f1: { mean: 0.85 }, precision: { mean: 0.8 }, recall: { mean: 0.9 } }, outOfDomain: { f1: { mean: 0.7 } } } }] }],
    },
    meta: {},
  };

  test('lists companies, opens one, and never calls it a verdict', async () => {
    greenwashingService.overview.mockResolvedValue(overview);
    greenwashingService.company.mockResolvedValue({ data: { symbol: 'AAA', name: 'Aaa Ltd', fiscalYear: 'FY25', summary: overview.data.companies[0], claims: [claim], claimsStored: 1 }, meta: {} });
    renderWithProviders(<GreenwashingPage />);
    expect(await screen.findByText(/Signals to review, not a verdict/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^How the models were tested/ }));
    expect(screen.getByText('0.85')).toBeInTheDocument();
    expect(screen.getByText(/exact McNemar: p < 0.001/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'AAA' }));
    expect(await screen.findByText('“We reduced our emissions by 12% versus FY22.”')).toBeInTheDocument();
    expect(screen.getByText('Worth a closer look: figures moved the other way.')).toBeInTheDocument();
    expect(screen.getByText(/Previous year 100 tCO2e → this year 120 tCO2e/)).toBeInTheDocument();
    expect(greenwashingService.company).toHaveBeenCalledWith('AAA');
  });

  test('check box sends the text and the chosen company', async () => {
    greenwashingService.overview.mockResolvedValue(overview);
    greenwashingService.check.mockResolvedValue({ data: { sentences: [claim, { text: 'Our office is in Pune.', isClaim: false, claimProb: 0.03 }], models: { claim: 'distilbert' } }, meta: {} });
    renderWithProviders(<GreenwashingPage />);
    const box = await screen.findByLabelText('Text to check');
    const check = screen.getByRole('button', { name: 'Check' });
    expect(check).toBeDisabled();
    await userEvent.type(box, 'We reduced our emissions by 12% versus FY22.');
    await userEvent.selectOptions(screen.getByLabelText(/Compare with a company/), 'AAA');
    await userEvent.click(check);
    await waitFor(() => expect(greenwashingService.check).toHaveBeenCalledWith('We reduced our emissions by 12% versus FY22.', 'AAA'));
    const result = await screen.findByTestId('gw-check-result');
    expect(within(result).getByText(/not read as an environmental claim/)).toBeInTheDocument();
    expect(within(result).getByText('number')).toBeInTheDocument();
  });
});
