import { describe, expect, it } from 'vitest';
import { feedReading } from '../content/newsReadings.js';
import { formatPct } from '../utils/format.js';

describe('the public website', () => {
  it('names the time of the last GDELT update and does not call a missing provider a problem', () => {
    const s = feedReading({ stored: 629, today: 12, lastRuns: { india: null, world: null, gdelt: '2026-12-19T05:00:00Z' } });
    expect(s).toMatch(/Last updated 19 Dec 2026/);
    expect(s).not.toMatch(/Finnhub|failed/);
  });

  it('shows a move too small to see as 0.00%, neither up nor down', () => {
    expect([formatPct(-0.001), formatPct(0.001), formatPct(0), formatPct(-0.01), formatPct(1.5)]).toEqual(['0.00%', '0.00%', '0.00%', '−0.01%', '+1.50%']);
  });
});
