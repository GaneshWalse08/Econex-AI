// helpers.js sets the test environment variables, so it must be evaluated before any app module
import { startTestEnv, stopTestEnv } from './helpers.js';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';

const { mlClient } = await import('../src/integrations/mlService.client.js');
const { checkEodFreshness, expectedSessionDate } = await import('../src/jobs/marketJobs.js');

// IST = UTC+5:30. 2026-12-14 is a Monday.
const ist = (date, hhmm) => new Date(`${date}T${hhmm}:00+05:30`);

describe('expected trading session (IST)', () => {
  test('after 16:00 on a weekday it is today', () => {
    expect(expectedSessionDate(ist('2026-12-14', '16:05'))).toBe('2026-12-14');
  });
  test('before 16:00 it is the previous weekday (Monday morning → Friday)', () => {
    expect(expectedSessionDate(ist('2026-12-14', '10:00'))).toBe('2026-12-11');
    expect(expectedSessionDate(ist('2026-12-15', '09:00'))).toBe('2026-12-14');
  });
  test('weekends fall back to Friday', () => {
    expect(expectedSessionDate(ist('2026-12-12', '20:00'))).toBe('2026-12-11');
    expect(expectedSessionDate(ist('2026-12-13', '23:30'))).toBe('2026-12-11');
  });
  test('late evening IST that is already the next UTC day is handled', () => {
    expect(expectedSessionDate(new Date('2026-12-14T20:00:00Z'))).toBe('2026-12-14');
  });
});

describe('EOD catch-up', () => {
  let ingest;
  beforeAll(async () => { await startTestEnv(); });
  afterAll(async () => { await stopTestEnv(); });
  beforeEach(async () => {
    await mongoose.connection.collection('marketsnapshots').deleteMany({});
    ingest = jest.spyOn(mlClient, 'ingest').mockResolvedValue({ status: 'completed', durationSec: 1 });
  });
  afterEach(() => ingest.mockRestore());

  test('does nothing when the latest close is already stored', async () => {
    await mongoose.connection.collection('historicalprices').insertOne({ date: new Date('2026-12-14T00:00:00Z'), meta: { symbol: '^NSEI' }, close: 1 });
    const r = await checkEodFreshness(ist('2026-12-14', '17:00'));
    expect(r.action).toBe('fresh');
    expect(ingest).not.toHaveBeenCalled();
  });

  test('runs the EOD job when a weekday close is missing, at most twice per day', async () => {
    // A quote fetched in the middle of the 16th must not be mistaken for that day's close (happened on 15 December 2026).
    await mongoose.connection.collection('marketsnapshots').insertOne({ sessionDate: '2026-12-16', fetchedAt: new Date() });
    const now = ist('2026-12-16', '17:00'); // a date no other test uses, so the attempt counter starts at 0
    expect((await checkEodFreshness(now)).action).toBe('ran');
    expect(ingest).toHaveBeenCalledWith('eod');
    expect((await checkEodFreshness(now)).action).toBe('ran');
    expect((await checkEodFreshness(now)).action).toBe('gave_up'); // e.g. an exchange holiday: no data to load
    expect(ingest).toHaveBeenCalledTimes(2);
  });
});
