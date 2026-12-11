import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import Explain from '../components/help/Explain.jsx';
import PageIntro from '../components/help/PageIntro.jsx';
import Term from '../components/help/Term.jsx';
import { EXPLAINERS, MODULE_ABOUT, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import {
  breadthReading, broadReading, indicesReading, moversReading, performanceReading, quoteReading, riskReading,
  sectorIndicesReading, sectorReading, vixReading,
} from '../content/readings.js';
import { setBeginnerMode } from '../hooks/useBeginnerMode.js';
import { navGroups } from '../routes/navigation.js';

beforeEach(() => {
  localStorage.clear();
  act(() => setBeginnerMode(true));
});

describe('readings: plain sentences from current numbers', () => {
  test('indices, breadth and VIX describe the day without predicting', () => {
    const idx = [
      { symbol: '^NSEI', name: 'NIFTY 50', changePct: 0.79 },
      { symbol: '^BSESN', name: 'SENSEX', changePct: 0.93 },
      { symbol: '^NSEMDCP50', name: 'Midcap 50', changePct: 1.4 },
    ];
    expect(indicesReading(idx)).toBe('NIFTY 50 rose 0.79% and SENSEX rose 0.93%: a modest move for large Indian companies (prices went up).');
    expect(broadReading(idx)).toMatch(/^Mid-sized companies \(\+1\.40%\) did better than the largest ones/);
    expect(breadthReading({ advances: 85, declines: 61, total: 146 })).toBe('85 of 146 stocks rose (58%) and 61 fell: more risers than fallers, so the rise was fairly broad.');
    expect(vixReading({ indiaVix: 14.85, nifty20dRealizedVolPct: 15.95 })).toMatch(/calm range \(below 15\) by the usual rule of thumb\. Prices actually swung more/);
    expect(vixReading({ indiaVix: 24 })).toMatch(/nervous range/);
  });

  test('sectors and movers name the leader and laggard', () => {
    const sectors = [{ sector: 'Automobile', avgChangePct: 2.1 }, { sector: 'Chemicals', avgChangePct: -2.89 }, { sector: 'IT', avgChangePct: -1.06 }];
    expect(sectorReading(sectors)).toBe('1 of 3 sectors rose on average. Automobile led (+2.10%); Chemicals lagged (−2.89%).');
    expect(sectorIndicesReading([{ name: 'NIFTY IT', changePct: -0.88 }, { name: 'NIFTY Bank', changePct: 1.07 }])).toMatch(/1 of 2 sector indices rose\. Strongest: NIFTY Bank/);
    expect(moversReading([{ symbol: 'PIIND', name: 'PI Industries', changePct: -15.27 }], 'losers')).toBe('PIIND (PI Industries) fell the most, −15.27% since the previous close.');
  });

  test('stock readings', () => {
    expect(quoteReading({ last: 1284.7, changePct: 0.46 }, { low52w: 1152.2, high52w: 1611.8 }))
      .toBe('The share rose 0.46% since the previous close, and the price is in the middle part of its range for the past year (29% of the way from the 1-year low to the 1-year high).');
    expect(performanceReading({ '1Y': { returnPct: -16.46 } }, { currentDrawdownPct: -19.75 }))
      .toBe('Over the last year the share lost 16.46% including dividends, and it is currently 19.75% below its highest-ever close in the stored history.');
    expect(riskReading({ realizedVol1yPct: 24.22 })).toMatch(/^Its price swung about 24\.22% a year over the last year: moderately bumpy\./);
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
  test('beginner mode shows the explanation open; turning it off collapses it behind “What’s this?”', async () => {
    render(<><PageIntro page="marketOverview" title="Market overview" /><Explain id="breadth" reading="85 of 146 stocks rose." /></>);
    expect(screen.getByText(EXPLAINERS.breadth.what)).toBeVisible();
    expect(screen.getByText('85 of 146 stocks rose.')).toBeInTheDocument();
    expect(screen.getByText('How to use this page').closest('details')).toHaveAttribute('open');

    const toggle = screen.getByRole('switch', { name: /beginner explanations/i });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem('econex:beginner-mode')).toBe('off');
    expect(screen.getByText('What’s this?')).toBeInTheDocument();
    expect(screen.getByText('How to use this page').closest('details')).not.toHaveAttribute('open');
  });

  test('a term exposes its plain definition as the accessible description', () => {
    render(<Term k="pe">P/E</Term>);
    expect(screen.getByText('P/E')).toHaveAccessibleDescription(GLOSSARY.pe);
  });
});
