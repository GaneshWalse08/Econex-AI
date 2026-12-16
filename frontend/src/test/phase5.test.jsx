import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { EXPLAINERS, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import { collectionReading, coverageReading, linkReason, mixReading, moodText } from '../content/newsReadings.js';
import NewsPage from '../pages/News/NewsPage.jsx';
import { CURRENT_PHASE } from '../routes/navigation.js';
import { newsService } from '../services/ml.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/ml.service.js', () => ({
  newsService: { overview: vi.fn(), company: vi.fn(), models: vi.fn(), feed: vi.fn(), sentiment: vi.fn() },
}));
beforeEach(() => {
  vi.clearAllMocks();
  newsService.feed.mockResolvedValue({ data: { items: [], total: 0, page: 1, pages: 0, stored: 0, today: 0, sectors: [], sources: [], lastRuns: {} }, meta: {} });
});

// Synthetic fixtures (shapes match the API), not real headlines.
const article = (symbol, title, sentiment, seenAt = '2026-12-13T05:00:00Z') => ({
  symbol, title, url: `https://example.test/${encodeURIComponent(title)}`, domain: 'example.test', seenAt, sentiment, sentimentScore: 0,
  relation: 'about', mode: 'live', matchedName: symbol, rule: 'named_in_headline', timestampKind: 'published',
});
const overview = {
  data: {
    coverage: { articles: 3, mentioned: 5, companies: 2, from: '2026-01-01T00:00:00Z', to: '2026-12-13T05:00:00Z' },
    sources: [{ name: 'Marketaux', url: 'https://www.marketaux.com/' }],
    collection: { provider: 'Marketaux', status: 'quota_exhausted', caughtUp: false, live: true, lastSuccessAt: '2026-12-13T06:00:00Z' },
    stats: {
      companies: { days: 30, total: 115, about: 40, onlyMentioned: 25, none: Array.from({ length: 50 }, (_, i) => `NONE${i}`) },
      articles: 321, feed: { days: 7, listed: 400, received: 300, share: 0.75, waiting: 60, periodsNotAsked: 1 },
      requests: { limit: 25, used: 9, remaining: 16, feed: 8, search: 0, retries: 1 },
    },
    latest: [article('AAA', 'Aaa profit jumps', 'positive'), article('BBB', 'Bbb faces probe', 'negative')],
    last7: { since: '2026-12-06T05:00:00Z', total: 4, positive: 2, neutral: 1, negative: 1, unscored: 0 },
    companies30: [{ symbol: 'AAA', name: 'Aaa Ltd', articles: 2, positive: 2, negative: 0, meanScore: 0.7 }],
  },
  meta: { collected: true },
};
const models = {
  data: {
    models: [
      { model: 'vader', label: 'VADER (word-list rules)', selected: false, results: { test: { macroF1: 0.51 }, twitter: { macroF1: 0.42 }, phrasebank: { macroF1: 0.5 } } },
      { model: 'finbert', label: 'FinBERT (fine-tuned on Indian headlines)', selected: true,
        results: { test: { macroF1: 0.83, macroF1Seeds: { mean: 0.825, sd: 0.004, values: [0.82, 0.83, 0.825] } }, twitter: { macroF1: 0.7 }, phrasebank: { macroF1: 0.9 } } },
    ],
    significance: { finbert_vs_vader: 0.0001 },
    notes: ['FinBERT was trained on PhraseBank.'],
  },
  meta: { trained: true },
};

describe('Phase 5 readings', () => {
  test('mood and mix in plain words', () => {
    expect(moodText(0.45)).toBe('+0.45 (mostly good)');
    expect(moodText(-0.05)).toBe('−0.05 (mixed or neutral)');
    expect(moodText(null)).toBe('—');
    expect(mixReading({ total: 4, positive: 3, neutral: 0, negative: 1 })).toBe('4 headlines: 3 good (75%), 0 neutral (0%), 1 bad (25%). Good news outnumbered bad 3 to 1.');
    expect(mixReading({ total: 0 })).toBe('No headlines in this period.');
  });

  test('collection status and link reasons are honest', () => {
    expect(collectionReading(null)).toBe('No live collection has run yet.');
    expect(collectionReading({ provider: 'X', status: 'completed', caughtUp: false, lastSuccessAt: '2026-12-13T06:00:00Z' })).toMatch(/some news is missing/);
    expect(collectionReading({ provider: 'X', status: 'completed', caughtUp: true, lastSuccessAt: '2026-12-13T06:00:00Z' })).not.toMatch(/missing/);
    expect(linkReason({ matchedName: 'TCS', rule: 'named_in_text_only' })).toMatch(/only in the article’s text/);
    expect(linkReason({})).toBeNull();
  });

  test('coverage reading names what is missing and never turns unknown into zero', () => {
    const s = overview.data.stats;
    expect(coverageReading(s)).toBe('40 of 115 companies had news about them in the last 30 days. ECONEX received 300 of the 400 articles its news service listed. 60 are still to be fetched. 1 time period has not been checked yet.');
    expect(coverageReading({ ...s, feed: { share: null, periodsNotAsked: 0 } })).not.toMatch(/received/);
  });

  test('pages are live, explained, and every new term is defined', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(5);
    for (const k of ['news', 'newsImpact']) expect(PAGE_INTROS[k]?.summary, k).toBeTruthy();
    for (const k of ['newsLive', 'newsCoverage', 'newsCheck', 'newsMix', 'newsCompanies', 'newsCompany', 'newsLatest', 'newsModels', 'newsFeed', 'sectorImpact', 'sectorRecord']) {
      expect(EXPLAINERS[k]?.what, k).toBeTruthy();
    }
    for (const k of ['feedCoverage', 'apiRequests', 'aboutCompany', 'onlyMentioned', 'sameDay', 'nextDay', 'sentiment', 'vader', 'finbert', 'macroF1', 'outOfDomain', 'abnormalReturn', 'walkForward', 'dieboldMariano', 'rmse', 'auc', 'rankCorrelation', 'eventStudy']) {
      expect(GLOSSARY[k], k).toBeTruthy();
    }
  });
});

describe('News page', () => {
  test('coverage card: companies, articles, feed coverage and requests', async () => {
    newsService.overview.mockResolvedValue(overview);
    newsService.models.mockResolvedValue(models);
    renderWithProviders(<NewsPage />);
    await userEvent.click(await screen.findByRole('button', { name: /^News coverage/ }));
    for (const t of ['40', '25', '50', '321', '75%', '9 of 25', '16 left · 1 retry', '300 of 400 articles, last 7 days']) {
      expect(await screen.findByText(t)).toBeInTheDocument();
    }
    expect(screen.getByText('Companies with no relevant news (50)')).toBeInTheDocument();
  });

  test('shows the mix, headlines with links, models, live status, and credits the provider', async () => {
    newsService.overview.mockResolvedValue(overview);
    newsService.models.mockResolvedValue(models);
    renderWithProviders(<NewsPage />);
    expect(await screen.findByText(/4 headlines: 2 good \(50%\), 1 neutral \(25%\), 1 bad \(25%\)/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Aaa profit jumps' });
    expect(link).toHaveAttribute('href', 'https://example.test/Aaa%20profit%20jumps');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    await userEvent.click(screen.getByRole('button', { name: /^How the models were tested/ }));
    expect(await screen.findByText('0.830')).toBeInTheDocument();
    expect(screen.getByText(/3 runs: 0.825 ± 0.004/)).toBeInTheDocument();
    expect(screen.getByText(/vader p < 0.001/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Marketaux' })).toHaveAttribute('href', 'https://www.marketaux.com/');
    expect(screen.getByText('Live')).toBeInTheDocument();
    expect(screen.getByText(/daily request limit is used up, so some news is missing/)).toBeInTheDocument();
    expect(screen.getByText('Linked because the headline names “AAA”.')).toBeInTheDocument();
  });

  test('opens a company with its headlines', async () => {
    newsService.overview.mockResolvedValue(overview);
    newsService.models.mockResolvedValue(models);
    newsService.company.mockResolvedValue({ data: { symbol: 'AAA', name: 'Aaa Ltd', sector: 'IT', articles: [article('AAA', 'Aaa wins order', 'positive')],
      mentions: [{ ...article('AAA', 'Stocks to watch: Aaa', null), relation: 'mentioned', rule: 'round_up_headline', mode: 'backfill' }],
      daily: [{ date: '2026-12-12', newsCount: 1, newsMean: 0.8 }], mix: { total: 1, positive: 1, neutral: 0, negative: 0 } }, meta: {} });
    renderWithProviders(<NewsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'AAA' }));
    expect(await screen.findByText('Aaa Ltd (AAA)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aaa wins order' })).toBeInTheDocument();
    expect(newsService.company).toHaveBeenCalledWith('AAA');
    expect(screen.getByText(/Only mentioned in 1 other article \(not counted in the mood\)/)).toBeInTheDocument();
    expect(screen.getByText('Historical')).toBeInTheDocument();
  });

  test('switching to “only mentioned” asks the API for those and turns the mood filter off', async () => {
    newsService.overview.mockResolvedValue(overview);
    newsService.models.mockResolvedValue(models);
    renderWithProviders(<NewsPage />);
    await userEvent.selectOptions(await screen.findByLabelText('Filter by link'), 'mentioned');
    expect(newsService.overview).toHaveBeenLastCalledWith({ relation: 'mentioned' });
    expect(screen.getByLabelText('Filter by mood')).toBeDisabled();
  });

  test('says honestly when nothing has been collected', async () => {
    newsService.overview.mockResolvedValue({ data: { coverage: { articles: 0 }, latest: [], last7: null, companies30: [] }, meta: { collected: false } });
    newsService.models.mockResolvedValue({ data: null, meta: { trained: false } });
    renderWithProviders(<NewsPage />);
    expect(await screen.findByText('No company news yet')).toBeInTheDocument();
    expect(await screen.findByText('No news collected yet')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^How the models were tested/ }));
    expect(await screen.findByText('Models not trained yet')).toBeInTheDocument();
  });

  test('read a headline sends text and company and shows both readings', async () => {
    newsService.overview.mockResolvedValue(overview);
    newsService.models.mockResolvedValue(models);
    const p = { positive: 0.9, neutral: 0.08, negative: 0.02 };
    newsService.sentiment.mockResolvedValue({ data: { model: 'finbert', companyAware: true, company: 'Aaa',
      result: { label: 'positive', probabilities: p }, vader: { label: 'neutral', probabilities: { positive: 0, neutral: 1, negative: 0 } } }, meta: {} });
    renderWithProviders(<NewsPage />);
    await userEvent.type(screen.getByLabelText('Headline'), 'Aaa profit jumps 20%');
    await userEvent.type(screen.getByLabelText('Company (optional)'), 'Aaa');
    await userEvent.click(screen.getByRole('button', { name: 'Read' }));
    const box = await screen.findByTestId('news-check-result');
    expect(within(box).getByText('Good news')).toBeInTheDocument();
    expect(within(box).getByText(/good 90%/)).toBeInTheDocument();
    expect(newsService.sentiment).toHaveBeenCalledWith('Aaa profit jumps 20%', 'Aaa');
  });
});
