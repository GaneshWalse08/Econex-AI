import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import Explain from '../components/help/Explain.jsx';
import PageIntro from '../components/help/PageIntro.jsx';
import Term from '../components/help/Term.jsx';
import { EXPLAINERS, MODULE_ABOUT, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import {
  bollingerReading, breadthReading, broadReading, drawdownReading, indicesReading, macdReading, moversReading, ohlcReading,
  performanceReading, quoteReading, rangeReading, riskReading, rsiReading, sectorIndicesReading, sectorReading, smaReading,
  smaSummary, tenThousand, trendReading, vixReading,
} from '../content/readings.js';
import CollapsibleCard from '../components/ui/CollapsibleCard.jsx';
import { setBeginnerMode } from '../hooks/useBeginnerMode.js';
import { navGroups } from '../routes/navigation.js';

beforeEach(() => {
  localStorage.clear();
  act(() => setBeginnerMode(true));
});

describe('readings: plain sentences from current numbers', () => {
  test('indices, breadth and VIX describe the day in plain words', () => {
    const idx = [
      { symbol: '^NSEI', name: 'NIFTY 50', changePct: 0.79 },
      { symbol: '^BSESN', name: 'SENSEX', changePct: 0.93 },
      { symbol: '^NSEMDCP50', name: 'Midcap 50', changePct: 1.4 },
    ];
    expect(indicesReading(idx)).toBe('NIFTY 50 went up 0.79% and SENSEX went up 0.93%. A normal day, with prices slightly up.');
    expect(indicesReading([{ symbol: '^NSEI', changePct: -2.4 }])).toBe('NIFTY 50 went down 2.40%. A very big fall for one day.');
    expect(broadReading(idx)).toMatch(/^Medium-sized companies \(Midcap 50: \+1\.40%\) did better than the biggest companies/);
    expect(breadthReading({ advances: 85, declines: 61, total: 146 })).toBe('85 of our 146 companies went up (58%) and 61 went down. So more companies rose than fell.');
    expect(vixReading({ indiaVix: 14.85 })).toBe('India VIX is 14.85. That is in the calm zone (below 15): investors are not expecting big jumps right now (rule of thumb).');
    expect(vixReading({ indiaVix: 24 })).toMatch(/nervous zone/);
  });

  test('sectors and movers name the best and worst, with a ₹100 example', () => {
    const sectors = [{ sector: 'Automobile', avgChangePct: 2.1 }, { sector: 'Chemicals', avgChangePct: -2.89 }, { sector: 'IT', avgChangePct: -1.06 }];
    expect(sectorReading(sectors)).toBe('1 of 3 business types went up on average. Best: Automobile (+2.10%). Worst: Chemicals (−2.89%).');
    expect(sectorIndicesReading([{ name: 'NIFTY IT', changePct: -0.88 }, { name: 'NIFTY Bank', changePct: 1.07 }])).toMatch(/^1 of 2 business types went up\. Best: NIFTY Bank/);
    expect(moversReading([{ symbol: 'PIIND', name: 'PI Industries', changePct: -15.27 }], 'losers'))
      .toBe('PIIND (PI Industries) went down the most: −15.27%. A share that cost ₹100 at the previous close would now cost about ₹84.73.');
  });

  test('stock readings use ₹10,000 and plain comparisons', () => {
    expect(quoteReading({ last: 1284.7, changePct: 0.46 }, { low52w: 1152.2, high52w: 1611.8 }))
      .toBe('The price went up 0.46% since the previous trading day. In the last year one share cost as little as ₹1,152.20 and as much as ₹1,611.80. Today’s price is closer to the low end.');
    expect(performanceReading({ '1Y': { returnPct: -16.46 } }, { currentDrawdownPct: -19.75 }))
      .toBe('If you had put ₹10,000 into this share one year ago, it would be worth about ₹8,354 today (−16.46%). Right now the price is 19.75% below its best price in our data.');
    expect(riskReading({ realizedVol1yPct: 24.22 })).toMatch(/^Over the last year this share’s price moved up and down at about 24\.22% a year\. That is medium bumpy\./);
    expect(tenThousand(7.3)).toBeCloseTo(10730);
  });

  test('chart guide explains range, candle numbers, SMA lines and indicators with real values', () => {
    const rows = [
      { date: '2025-12-11', close: 1537.8 },
      { date: '2026-06-01', close: 1611.8 },
      { date: '2026-12-11', open: 1274, high: 1291, low: 1269, close: 1284.7, volume: 13800000, sma20: 1300, sma50: 1273.08, sma200: 1316.52,
        bbUpper: 1330, bbLower: 1262, rsi14: 39.89, macd: -5.2, signal: -3.1, drawdownPct: -19.75 },
    ];
    const last = rows.at(-1);
    expect(rangeReading('1Y', rows)).toBe('You are looking at the last 1 year: from 11 Dec 2025 to 11 Dec 2026 (3 trading days). Each point on the line is one day’s closing price.');
    expect(trendReading(rows)).toBe('In this period the price went down from ₹1,537.80 to ₹1,284.70 (−16.46%). Its highest closing price was ₹1,611.80 on 1 Jun 2026, and its lowest was ₹1,284.70 on 11 Dec 2026.');
    expect(ohlcReading(last)).toBe('On 11 Dec 2026, one share started the day at ₹1,274.00 (O = Open), went as high as ₹1,291.00 (H = High), as low as ₹1,269.00 (L = Low), and finished at ₹1,284.70 (C = Close). It finished higher than it started. 1.38 Cr shares were traded (Vol).');
    expect(smaReading(last, 50)).toBe('50 DMA = ₹1,273.08. This is the average closing price of the last 50 trading days (about 2½ months). Today’s price (₹1,284.70) is 0.91% above this line. So today’s price is higher than its average over roughly the last 2½ months.');
    expect(smaReading(last, 200)).toMatch(/is 2\.42% below this line\. So today’s price is lower than its average/);
    expect(smaReading({ close: 10 }, 200)).toBe('200 DMA: not enough price history yet to work out a 200-day average.');
    expect(smaSummary(last)).toMatch(/^The price is above some average lines and below others/);
    expect(smaSummary({ close: 10, sma50: 6, sma200: 7 })).toMatch(/ABOVE all its average lines/);
    expect(bollingerReading(last)).toBe('Bollinger bands: the recent “normal range” is ₹1,262.00 to ₹1,330.00. Today’s price (₹1,284.70) is comfortably inside the range.');
    expect(rsiReading(last)).toBe('RSI is 39.9: normal (between 30 and 70). The price has not been rising or falling unusually fast.');
    expect(macdReading(last)).toMatch(/blue line \(−5\.2\) is below the orange line \(−3\.1\): the recent upward push has been fading/);
    expect(drawdownReading(last)).toBe('The price is 19.75% below its best closing price in our data. ₹10,000 of shares bought at that best price would be worth about ₹8,025 now.');
  });

  test('missing data gives no sentence rather than an invented one', () => {
    expect(indicesReading([])).toBeNull();
    expect(breadthReading({ total: 0 })).toBeNull();
    expect(vixReading({})).toBeNull();
    expect(sectorReading([{ sector: 'IT', avgChangePct: null }])).toBeNull();
    expect(moversReading([], 'gainers')).toBeNull();
    expect(quoteReading(null)).toBeNull();
    expect(performanceReading({ '1Y': { returnPct: null } })).toBeNull();
    expect(riskReading({})).toBeNull();
    expect(rangeReading('1Y', [])).toBeNull();
    expect(trendReading([{ close: 1 }])).toBeNull();
    expect(ohlcReading({ close: 1 })).toBeNull();
    expect(bollingerReading({ close: 1 })).toBeNull();
    expect(rsiReading({})).toBeNull();
    expect(macdReading({ macd: 1 })).toBeNull();
    expect(drawdownReading({})).toBeNull();
  });
});

describe('content coverage', () => {
  test('every planned module has a plain description; every page intro has steps', () => {
    const planned = navGroups.flatMap((g) => g.items).filter((i) => i.phase > 2);
    for (const item of planned) expect(MODULE_ABOUT[item.path], item.path).toBeTruthy();
    for (const [page, intro] of Object.entries(PAGE_INTROS)) {
      expect(intro.summary, page).toBeTruthy();
      expect(intro.steps.length, page).toBeGreaterThan(0);
    }
    for (const [key, e] of Object.entries(EXPLAINERS)) expect(e.what, key).toBeTruthy();
    expect(Object.keys(GLOSSARY).length).toBeGreaterThan(40);
  });
});

describe('Explain / PageIntro / Term', () => {
  test('the beginner switch shows or completely hides the help boxes and the page guide', async () => {
    render(<><PageIntro page="marketOverview" title="Market overview" /><Explain id="breadth" reading="85 of 146 stocks rose." /></>);
    expect(screen.getByText(EXPLAINERS.breadth.what)).toBeVisible();
    expect(screen.getByText('85 of 146 stocks rose.')).toBeInTheDocument();
    expect(screen.getByText('How to use this page')).toBeInTheDocument();
    expect(screen.getByText(PAGE_INTROS.marketOverview.summary)).toBeInTheDocument();

    const toggle = screen.getByRole('switch', { name: /beginner explanations/i });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem('econex:beginner-mode')).toBe('off');
    for (const t of [EXPLAINERS.breadth.what, 'What’s this?', 'How to use this page', PAGE_INTROS.marketOverview.summary]) expect(screen.queryByText(t)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Market overview' })).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.getByText('How to use this page')).toBeInTheDocument();
  });

  test('a collapsible card loads its content only when opened', async () => {
    const Inner = vi.fn(() => <p>table</p>);
    render(<CollapsibleCard title="How it was tested" explain="breadth" reading="Conclusion."><Inner /></CollapsibleCard>);
    const button = screen.getByRole('button', { name: 'How it was tested' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(Inner).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(screen.getByText('table')).toBeVisible();
    expect(screen.getByText('Conclusion.')).toBeVisible();
    await userEvent.click(button);
    expect(screen.queryByText('table')).not.toBeInTheDocument();
  });

  test('a term exposes its plain definition as the accessible description', () => {
    render(<Term k="pe">P/E</Term>);
    expect(screen.getByText('P/E')).toHaveAccessibleDescription(GLOSSARY.pe);
  });
});
