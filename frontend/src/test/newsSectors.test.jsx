import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { feedReading, recordReading, sectorReading, sectorsReading } from '../content/newsReadings.js';
import { SECTOR_DRIVERS } from '../content/sectorDrivers.js';
import AllNewsCard from '../pages/News/AllNewsCard.jsx';
import NewsImpactPage from '../pages/News/NewsImpactPage.jsx';
import { newsService } from '../services/ml.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/ml.service.js', () => ({ newsService: { feed: vi.fn(), sectors: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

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
    expect(screen.queryByRole('link', { name: 'Banks rally' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Headlines and day by day: Banking' }));
    expect(screen.getByRole('link', { name: 'Banks rally' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All Banking news →' })).toHaveAttribute('href', '/news?sector=Banking');
    expect(screen.getByText('not closed yet')).toBeInTheDocument();
    expect(screen.getByText(SECTOR_DRIVERS.Banking)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '20 trading days' }));
    expect(newsService.sectors).toHaveBeenLastCalledWith(20);
  });

  test('says so when nothing has been collected', async () => {
    newsService.sectors.mockResolvedValue({ data: null, meta: { collected: false } });
    renderWithProviders(<NewsImpactPage />);
    expect(await screen.findByText('No sector news yet')).toBeInTheDocument();
  });
});
