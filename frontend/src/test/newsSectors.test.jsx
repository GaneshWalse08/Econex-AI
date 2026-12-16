import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { feedReading, forecastReading, pastReading, recordReading, sectorReading, sectorsReading } from '../content/newsReadings.js';
import { SECTOR_DRIVERS } from '../content/sectorDrivers.js';
import AllNewsCard from '../pages/News/AllNewsCard.jsx';
import NewsImpactPage from '../pages/News/NewsImpactPage.jsx';
import { newsService } from '../services/ml.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/ml.service.js', () => ({ newsService: { feed: vi.fn(), sectors: vi.fn(), impact: vi.fn() } }));
beforeEach(() => { vi.clearAllMocks(); newsService.impact.mockResolvedValue(past); });

// Synthetic fixtures (shapes match the API), not real headlines.
const feed = {
  data: {
    items: [
      { id: 'a', title: 'Banks rally while steel slumps', summary: 'A made-up summary.', url: 'https://example.test/a', domain: 'example.test', publishedAt: '2026-12-16T05:00:00Z', region: 'India', sentiment: 'neutral',
        sectors: [{ sector: 'Banking', sentiment: 'positive' }, { sector: 'Metals & Mining', sentiment: 'negative' }], companies: [{ symbol: 'AAA', relation: 'mentioned' }] },
      { id: 'b', title: 'Village fair opens', summary: null, url: 'https://example.test/b', domain: 'example.test', publishedAt: '2026-12-15T05:00:00Z', region: 'World', category: 'forex', sentiment: 'neutral', sectors: [], companies: [] },
    ],
    total: 61, page: 1, pages: 3, stored: 61, today: 9, sectors: ['Banking', 'Metals & Mining'], sources: [], lastRuns: { world: null },
  },
  meta: {},
};
const past = {
  data: {
    window: { from: '2026-06-08', to: '2026-12-15', articles: 9000, stocks: 146 }, source: { name: 'The GDELT Project', url: 'https://www.gdeltproject.org/' },
    dataCheck: { days: 198, daysWithoutNews: 0, companies: 140, sites: 300, perDayMedian: 170 }, testPeriod: { from: '2026-09-01', to: '2026-12-14', days: 70 },
    sectorRecord: { correlation: { cases: 700, sameDay: { rho: 0.22, ci95: [0.15, 0.29] }, nextDay: { rho: 0.01, ci95: [-0.06, 0.08] } }, sameDay: { cases: 400, needed: 30, same: 240, byChance: 0.5, ci95: [0.55, 0.65] }, nextDay: { cases: 390, needed: 30, same: 200, byChance: 0.5, ci95: [0.46, 0.56] },
      bySector: [{ sector: 'Banking', when: 'sameDay', cases: 80, same: 50 }, { sector: 'Banking', when: 'nextDay', cases: 78, same: 40 }] },
    targets: [{ target: 'direction', label: 'Next-day up or down vs NIFTY 50', families: [{ family: 'linear', price: { all: { accuracy: 0.512 } }, price_news: { all: { accuracy: 0.508 }, naive: { accuracy: 0.505 } }, verdict: { all: 'no_clear_difference', vsNaive: 'no_clear_difference' } }] }],
  },
  meta: { trained: true },
};
const sector = (name, x) => ({ sector: name, newsCount: 4, indiaCount: 3, positive: 3, neutral: 1, negative: 0, meanScore: 0.6, mood: 'good', movePct: 1.5, marketPct: 1, relativePct: 0.5, match: 'same', stocks: 12,
  daily: [{ date: '2026-12-15', closed: true, newsCount: 3, meanScore: 0.6, movePct: 1.5, relativePct: 0.5 }, { date: '2026-12-16', closed: false, newsCount: 1, meanScore: 0.5, movePct: null, relativePct: null }],
  headlines: [{ id: 'a', title: 'Banks rally', url: 'https://example.test/a', domain: 'example.test', region: 'India', publishedAt: '2026-12-15T05:00:00Z', sentiment: 'positive' }], ...x });
const impact = {
  data: { days: 5, from: '2026-12-10', to: '2026-12-16', closedDays: 4, lastClose: '2026-12-15', openDays: 1, sources: [{ name: 'Finnhub', url: 'https://finnhub.io/' }],
    sectors: [sector('Banking'), sector('Realty', { newsCount: 1, mood: 'too_few', match: null, movePct: null, relativePct: null }), sector('Telecom', { newsCount: 0, mood: 'too_few', match: null })],
    record: { sameDay: { cases: 40, needed: 30, same: 22 }, nextDay: { cases: 12, needed: 30, same: null } } },
  meta: { collected: true },
};

describe('readings', () => {
  test('never claim a cause, a mood from too few headlines, or a pattern from too few cases', () => {
    expect(sectorReading(impact.data.sectors[0])).toBe('News was mostly good. ₹10,000 spread equally over its shares would have become about ₹10,150.');
    expect(sectorReading(impact.data.sectors[1])).toBe('Too few headlines to judge the mood. There is no closing price for this period yet.');
    expect(sectorReading({ sector: 'Whole market', mood: 'bad', movePct: -0.5 })).toBe('News was mostly bad. The NIFTY 50 fell 0.5%.');
    expect(sectorsReading(impact.data)).toBe('Mostly good news: Banking. The newest day has no closing price yet, so only its news is counted.');
    expect(recordReading({ cases: 12, needed: 30, same: null })).toBe('not enough data yet (12 of 30 clear cases).');
    expect(recordReading({ cases: 40, needed: 30, same: 22 })).toMatch(/22 of 40 cases \(55%\)\. 50% would be a coin toss/);
  });

  test('feed status says when world news is missing or failed', () => {
    expect(feedReading(feed.data)).toMatch(/61 articles stored, 9 of them published today\. World news from Finnhub is not connected yet/);
    expect(feedReading({ ...feed.data, lastRuns: { world: { status: 'failed' } } })).toMatch(/failed/);
    expect(feedReading({ ...feed.data, lastRuns: { world: { status: 'completed', startedAt: '2026-12-16T05:00:00Z' } } })).toMatch(/World news last updated/);
  });
});

describe('All news', () => {
  test('shows every article by day with summary, sector moods and source, including news without a sector', async () => {
    newsService.feed.mockResolvedValue(feed);
    renderWithProviders(<AllNewsCard />);
    expect(await screen.findByRole('link', { name: 'Banks rally while steel slumps' })).toHaveAttribute('rel', 'noreferrer');
    expect(screen.getByText('A made-up summary.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Banking: good news' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Metals & Mining: bad news' })).toBeInTheDocument();
    expect(screen.getByText('General news: no sector')).toBeInTheDocument();
    expect(screen.getByText('World · Currencies')).toBeInTheDocument();
    expect(screen.getByText('Names AAA')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);
  });

  test('clicking a sector filters, paging works, and a new filter returns to page 1', async () => {
    newsService.feed.mockResolvedValue(feed);
    renderWithProviders(<AllNewsCard />);
    await userEvent.click(await screen.findByRole('button', { name: 'Older' }));
    await waitFor(() => expect(newsService.feed).toHaveBeenLastCalledWith({ page: 2 }));
    await userEvent.click(await screen.findByRole('button', { name: 'Banking: good news' }));
    await waitFor(() => expect(newsService.feed).toHaveBeenLastCalledWith({ sector: 'Banking', page: 1 }));
    expect(await screen.findByText('Good news', { selector: 'span' })).toBeInTheDocument(); // the mood for Banking, not the overall one
    await userEvent.type(screen.getByLabelText('Search news'), 'steel');
    await waitFor(() => expect(newsService.feed).toHaveBeenLastCalledWith({ sector: 'Banking', q: 'steel', page: 1 }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(newsService.feed).toHaveBeenLastCalledWith({ page: 1 }));
  });
});

describe('News impact by sector', () => {
  test('mood next to the real move, details on demand, quiet sectors named, honest track record', async () => {
    newsService.sectors.mockResolvedValue(impact);
    renderWithProviders(<NewsImpactPage />);
    expect(await screen.findByRole('heading', { name: 'Banking' })).toBeInTheDocument();
    expect(newsService.sectors).toHaveBeenCalledWith(5);
    expect(screen.getByText('Prices moved the same way')).toBeInTheDocument();
    expect(screen.getByText('+1.50%')).toBeInTheDocument();
    expect(screen.getByText('No headlines in this period: Telecom.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Does the news mood match the prices?' }));
    expect(screen.getByText(/not enough data yet \(12 of 30 clear cases\)/)).toBeInTheDocument();
    expect(await screen.findByText(/240 of 400 cases \(60%\).*more than luck explains/)).toBeInTheDocument();
    expect(screen.getByText(/200 of 390 cases \(51%\).*no better than luck/)).toBeInTheDocument();
    expect(screen.getByText(/did not clearly improve any of them/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText(/None of the forecasts with news clearly beat a simple guess/)).toBeInTheDocument();
    expect(screen.getByText(/Link strength 0.22 .*a weak link/)).toBeInTheDocument();
    expect(screen.getByText(/Link strength 0.01 .*no clear link/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'The forecast test in numbers' }));
    expect(screen.getByRole('row', { name: /50.5% 51.2% 50.8% No clear difference/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'How this was tested, and its limits' }));
    expect(screen.getByText(/news on all 198 days/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Same-way cases by sector' }));
    expect(screen.getByRole('row', { name: 'Banking 63% of 80 51% of 78' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Banks rally' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Headlines and day by day: Banking' }));
    expect(screen.getByRole('link', { name: 'Banks rally' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All Banking news →' })).toHaveAttribute('href', '/news?sector=Banking');
    expect(screen.getByText('not closed yet')).toBeInTheDocument();
    expect(screen.getByText(SECTOR_DRIVERS.Banking)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '20 trading days' }));
    expect(newsService.sectors).toHaveBeenLastCalledWith(20);
  });

  test('readings of the past test: less than luck, too little data, a real improvement', () => {
    expect(pastReading({ cases: 100, same: 30, byChance: 0.5, ci95: [0.2, 0.4] })).toMatch(/less than luck/);
    expect(pastReading({ cases: 5, needed: 30, same: null })).toBe('not enough data (5 of 30 clear cases).');
    expect(forecastReading([{ label: 'Size of next-day move', families: [{ verdict: { all: 'news_helps' } }, { verdict: { all: 'news_hurts' } }] }]))
      .toMatch(/clearly improved 1 of them \(size of next-day move\)\. It made 1 clearly worse/);
    const real = forecastReading([
      { target: 'direction', label: 'Next-day up or down vs NIFTY 50', families: [{ verdict: { all: 'no_clear_difference', vsNaive: 'no_clear_difference' } }] },
      { target: 'move_size', label: 'Size of next-day move', families: [{ price: { all: { rmse: 0.01163 } }, price_news: { all: { rmse: 0.01162 } }, verdict: { all: 'news_helps', vsNaive: 'beats_naive' } }] }]);
    expect(real).toMatch(/The gain is tiny: the typical error fell by less than 0\.1%/);
    expect(real).toMatch(/News did not help to tell whether a share would go up or down/);
    expect(forecastReading([])).toBe('The forecast test has not been run yet.');
  });

  test('says so when nothing has been collected', async () => {
    newsService.sectors.mockResolvedValue({ data: null, meta: { collected: false } });
    renderWithProviders(<NewsImpactPage />);
    expect(await screen.findByText('No sector news yet')).toBeInTheDocument();
  });
});
