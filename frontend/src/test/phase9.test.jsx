import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { EXPLAINERS, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import { attentionText, fileRows, inputRows, JOBS, notUsedReading, similarReading } from '../content/modelReadings.js';
import { setBeginnerMode } from '../hooks/useBeginnerMode.js';
import ModelsPage from '../pages/Models/ModelsPage.jsx';
import AppRouter from '../routes/AppRouter.jsx';
import { authService } from '../services/auth.service.js';
import { systemService } from '../services/system.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/system.service.js', () => ({ systemService: { health: vi.fn(), models: vi.fn(), modelChecks: vi.fn() } }));
vi.mock('../services/auth.service.js', () => ({ authService: { login: vi.fn(), register: vi.fn(), logout: vi.fn(), logoutEverywhere: vi.fn(), me: vi.fn() } }));

// Made-up numbers.
const job = (key, extra = {}) => ({ key, module: 'M6', ours: 0.8, simple: 0.5, gate: 'passed', inUse: true, method: 'FinBERT', version: 'm6-v1', runId: 'abcdef1234567890', trainedAt: '2026-12-14T21:00:00Z', n: 200, ...extra });
const jobs = [
  job('news_sentiment', { right: 0.81, elsewhere: { ours: 0.6, simple: 0.4, n: 50 } }),
  job('claim_detection', { right: 0.9, elsewhere: { ours: 0.34, simple: 0.58, n: 50 } }),
  job('portfolio', { ours: 0.12, simple: 0.18, returnProven: false }),
  job('esg_score', { ours: 7.9, simple: 8.0, gate: 'failed', inUse: false, simpleName: 'Overall median' }),
  job('news_impact', { ours: 0.53, simple: 0.54, gate: 'failed', inUse: false }),
];
const check = (extra = {}) => ({
  status: 'ok', checkedAt: '2026-12-19T13:45:00Z', jobs, attention: [], errors: {},
  similar: { news_sentiment: { words: 13, n: 60, right: 0.7, otherN: 140, otherRight: 0.85 } },
  files: { folders: { news_sentiment: { status: 'same' }, greenwashing: { status: 'missing' } } },
  freshness: [{ key: 'prices', at: '2026-12-18T00:00:00Z', status: 'fresh' }, { key: 'news', at: null, status: 'none' }],
  inputs: [{ job: 'news_sentiment', what: 'words', status: 'changed', psi: 1.1, then: 10, now: 13.5 }], ...extra,
});
const answer = (c = check(), history = []) => ({ check: c, history });
const open = async (data = answer()) => { systemService.modelChecks.mockResolvedValue(data); renderWithProviders(<ModelsPage />); await waitFor(() => expect(systemService.modelChecks).toHaveBeenCalled()); };
const card = (name) => screen.findByRole('article', { name });

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); act(() => setBeginnerMode(true)); });

describe('model evaluation page', () => {
  test('says first whether all is well, then shows each used model next to the simple way', async () => {
    await open();
    expect(await screen.findByRole('heading', { name: 'All 3 models in use beat the simple way' })).toBeInTheDocument();
    expect(screen.getByText(/2 others did not, so they are not used/)).toBeInTheDocument();
    const c = await card('Reading the mood of news');
    expect(c).toHaveTextContent('ECONEX80 of 100');
    expect(c).toHaveTextContent('Counting good and bad words50 of 100');
    expect(c).toHaveTextContent('It read about 81 of 100 test headlines correctly.');
    expect(await card('Building a calmer portfolio')).toHaveTextContent('about ₹1,200 instead of ₹1,800. It did not clearly earn more for the risk taken.');
  });

  test('a weak spot is on the card itself; the rest waits under "More details"', async () => {
    await open();
    expect(await card('Finding environmental claims')).toHaveTextContent('Weak spot: on sentences from a different source it scored only 34 of 100; the simple way scored 58.');
    const news = await card('Reading the mood of news');
    expect(news).not.toHaveTextContent(/Weak spot|abcdef12|harder test/);
    await userEvent.click(within(news).getByRole('button', { name: 'More details' }));
    expect(news).toHaveTextContent('it scored only 60 of 100; the simple way scored 40');
    expect(news).toHaveTextContent('it read 70 of 100 correctly, against 85 of 100 for the shorter ones');
    expect(news).toHaveTextContent('abcdef12');
    expect(within(news).getByRole('link', { name: /See it at work/ })).toHaveAttribute('href', '/news');
  });

  test('what failed and the health checks are there for those who open them', async () => {
    await open(answer(check(), [{ day: '2026-12-18', status: 'look', checkedAt: '2026-12-18T13:45:00Z' }, { day: '2026-12-19', status: 'ok', checkedAt: '2026-12-19T13:45:00Z' }]));
    await userEvent.click(await screen.findByRole('button', { name: /Tested, but not used \(2\)/ }));
    expect(screen.getByText(/So ECONEX shows no price forecast/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Health checks/ }));
    expect(screen.getByRole('table')).toHaveTextContent('10 words13.5 wordsClearly different1.1');
    expect(screen.getByText('nothing stored yet')).toBeInTheDocument();
    expect(screen.getByText('not on this computer, so not checked')).toBeInTheDocument();
    expect(screen.getByText(/needed a look/)).toBeInTheDocument();
  });

  test('a problem is named at the top and never called fine', async () => {
    const bad = jobs.map((j) => (j.key === 'portfolio' ? { ...j, gate: 'failed' } : j));
    await open(answer(check({ status: 'problem', jobs: bad, attention: [{ kind: 'gate', key: 'portfolio' }, { kind: 'late', key: 'prices' }] })));
    expect(await screen.findByRole('heading', { name: '2 of 3 models in use beat the simple way' })).toBeInTheDocument();
    expect(screen.getByText('“Building a calmer portfolio” is used although it did not beat the simple way.')).toBeInTheDocument();
    expect(screen.getByText('Share prices: no recent update.')).toBeInTheDocument();
    expect(screen.queryByText('All checks fine')).not.toBeInTheDocument();
    expect(await card('Building a calmer portfolio')).toHaveTextContent('Did not pass');
  });

  test('no check yet, and a failed load, are said plainly', async () => {
    await open(answer(null));
    expect(await screen.findByText('Not checked yet')).toBeInTheDocument();
    systemService.modelChecks.mockRejectedValue({ message: 'Server is down' });
    renderWithProviders(<ModelsPage />);
    expect(await screen.findByText('Server is down')).toBeInTheDocument();
  });

  test('with the beginner switch off the help is gone and the results stay', async () => {
    act(() => setBeginnerMode(false));
    await open();
    expect(await card('Reading the mood of news')).toBeInTheDocument();
    expect(screen.queryByTestId('explain-modelsUsed')).not.toBeInTheDocument();
    expect(screen.queryByText('How to use this page')).not.toBeInTheDocument();
  });

  test('the menu item opens the real page', async () => {
    systemService.modelChecks.mockResolvedValue(answer());
    renderWithProviders(<AppRouter />, { route: '/models', preloadedState: { auth: { user: { id: '1', name: 'Asha', role: 'user' }, status: 'authenticated', error: null, submitting: false } } });
    expect(await screen.findByRole('heading', { name: 'Model Evaluation' })).toBeInTheDocument();
    expect(screen.queryByText(/Planned · Phase/)).not.toBeInTheDocument();
  });
});

describe('the sentences', () => {
  test('a model that was slightly closer is not called a winner, and equal after rounding is called the same', () => {
    expect(notUsedReading(jobs[3])).toBe('The model was usually 7.9 points off. Simply guessing the middle of all companies was 8 points off. Such a small difference could be luck.');
    expect(notUsedReading(job('esg_g', { ours: 11.2, simple: 10.5, gate: 'failed', simpleName: 'Sector median' }))).toMatch(/middle company of the same sector was 10\.5 points off\. So the simple guess was better\.$/);
    expect(notUsedReading(job('emissions', { ours: 0.7012, simple: 0.6989, gate: 'failed' }))).toBe('The model was usually 5 times too high or too low, the same as simply guessing the middle of all companies.');
    expect(notUsedReading(job('water', { ours: null, gate: 'not_tested' }))).toBe('There is no stored test result yet.');
  });

  test('energy says how little is known about small companies', () => {
    expect(similarReading('energy', { asSmall: 1, n: 37, timesOff: 2.26, otherN: 75, otherTimesOff: 3.68 })).toMatch(/only 1 tested company was as small as a typical one, so we cannot be sure.*about 2\.3 times off; for the larger ones, 3\.7 times/);
  });

  test('missing values show a dash, logs become rupees, and market moves show their size', () => {
    const rows = inputRows([
      { job: 'energy', what: 'logRevenue', status: 'same', psi: 0, then: Math.log(1e7), now: Math.log(2e7) }, { job: 'recommendation', what: 'pe', status: 'too_few', psi: null },
      { job: 'portfolio', what: 'marketMoves', status: 'same', psi: 0, then: 0.0001, now: 0.0002, swingThen: 0.171, swingNow: 0.13 }]);
    expect(rows[0].then).toMatch(/^₹1(\.0+)? Cr$/);
    expect([rows[1].then, rows[1].now]).toEqual(['—', '—']);
    expect([rows[2].then, rows[2].now]).toEqual(['17.1% a year', '13% a year']);
  });

  test('every alert has words', () => {
    expect(attentionText({ kind: 'files', key: 'greenwashing' })).toBe('The model files of “Greenwashing analysis” are not the ones that were tested.');
    expect(attentionText({ kind: 'unchecked', key: 'inputs' })).toBe('Could not check whether the data has changed.');
    expect(fileRows({ folders: { news_sentiment: { status: 'changed' } } })[0]).toMatchObject({ ok: false, bad: true });
  });

  test('every term and explanation the page uses exists', () => {
    for (const j of Object.values(JOBS)) if (j.term) expect(GLOSSARY[j.term]).toBeTruthy();
    for (const k of ['drift', 'psi', 'mlflow', 'modelFingerprint']) expect(GLOSSARY[k]).toBeTruthy();
    for (const k of ['modelsUsed', 'modelsNotUsed', 'modelHealth', 'logoutEverywhere']) expect(EXPLAINERS[k]).toBeTruthy();
    expect(PAGE_INTROS.models.steps.length).toBeGreaterThan(1);
  });
});

describe('log out on all devices', () => {
  const start = () => renderWithProviders(<AppRouter />, { route: '/settings', preloadedState: { auth: { user: { id: '1', name: 'Asha', role: 'user' }, status: 'authenticated', error: null, submitting: false } } });

  test('goes to the login page when it worked', async () => {
    authService.logoutEverywhere.mockResolvedValue({ loggedOut: true, sessions: 2 });
    start();
    await userEvent.click(await screen.findByRole('button', { name: 'Log out everywhere' }));
    expect(await screen.findByLabelText('Password')).toBeInTheDocument();
  });

  test('does not pretend when the server could not do it', async () => {
    authService.logoutEverywhere.mockRejectedValue({ message: 'The server did not answer.' });
    start();
    await userEvent.click(await screen.findByRole('button', { name: 'Log out everywhere' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not done: The server did not answer. Your other devices may still be logged in.');
    expect(screen.getByRole('button', { name: 'Log out everywhere' })).toBeEnabled();
  });
});
