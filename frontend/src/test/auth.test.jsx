import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import authReducer, { login, SESSION_ENDED, sessionEnded } from '../redux/slices/authSlice.js';
import PlannedPage from '../pages/Planned/PlannedPage.jsx';
import AppRouter from '../routes/AppRouter.jsx';
import { authService } from '../services/auth.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/auth.service.js', () => ({
  authService: { login: vi.fn(), register: vi.fn(), logout: vi.fn(), me: vi.fn() },
}));
vi.mock('../services/market.service.js', () => ({
  marketService: { overview: vi.fn().mockRejectedValue({ code: 'DATA_NOT_READY', message: 'not ready' }) },
}));
vi.mock('../services/system.service.js', () => ({
  systemService: {
    health: vi.fn().mockResolvedValue({ status: 'ok', checkedAt: new Date().toISOString(), services: { api: { status: 'up' } } }),
    models: vi.fn().mockResolvedValue({ models: [], count: 0, note: 'No trained models registered yet.' }),
  },
}));

const anon = { auth: { user: null, status: 'anonymous', error: null, submitting: false } };
const authed = { auth: { user: { name: 'Asha Rao', email: 'asha@example.com', role: 'user' }, status: 'authenticated', error: null, submitting: false } };

beforeEach(() => vi.clearAllMocks());

describe('authSlice', () => {
  test('login.fulfilled stores the user and marks the session authenticated', () => {
    const state = authReducer(undefined, { type: login.fulfilled.type, payload: { name: 'A' } });
    expect(state).toMatchObject({ status: 'authenticated', user: { name: 'A' }, submitting: false });
  });

  test('an ended session signs the app out with the reason; a visitor who was not signed in sees no notice', () => {
    const state = authReducer(authed.auth, sessionEnded());
    expect(state).toMatchObject({ status: 'anonymous', user: null, notice: SESSION_ENDED });
    expect(authReducer(anon.auth, sessionEnded()).notice).toBeUndefined();
  });

  test('login.rejected keeps the server error message', () => {
    const state = authReducer(undefined, { type: login.rejected.type, payload: { message: 'Invalid email or password' } });
    expect(state.error.message).toBe('Invalid email or password');
  });
});

describe('routing & forms', () => {
  test('protected route redirects an anonymous user to login', async () => {
    renderWithProviders(<AppRouter />, { route: '/dashboard', preloadedState: anon });
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  test('a page asked after the sign-in ended leads to the sign-in page with the reason', async () => {
    const { api } = await vi.importActual('../services/api.js');
    const { store } = renderWithProviders(<AppRouter />, { route: '/system', preloadedState: authed });
    const ended = Object.assign(new Error('401'), { config: { url: '/watchlist' }, response: { status: 401, data: {} } });
    const reject = api.interceptors.response.handlers.find(Boolean).rejected;
    const { onSignedOut } = await vi.importActual('../services/api.js');
    const off = onSignedOut(() => store.dispatch(sessionEnded()));
    await expect(reject(ended)).rejects.toBe(ended);
    off();
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(SESSION_ENDED);
  });

  test('a wrong password is not taken for an ended session', async () => {
    const { api, onSignedOut } = await vi.importActual('../services/api.js');
    const seen = vi.fn();
    const off = onSignedOut(seen);
    const wrong = Object.assign(new Error('401'), { config: { url: '/auth/login' }, response: { status: 401, data: {} } });
    await expect(api.interceptors.response.handlers.find(Boolean).rejected(wrong)).rejects.toBe(wrong);
    off();
    expect(seen).not.toHaveBeenCalled();
  });

  test('login form validates before calling the API', async () => {
    renderWithProviders(<AppRouter />, { route: '/login', preloadedState: anon });
    await userEvent.click(await screen.findByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(authService.login).not.toHaveBeenCalled();
  });

  test('successful login navigates to the dashboard', async () => {
    authService.login.mockResolvedValue({ user: { name: 'Asha Rao', email: 'asha@example.com', role: 'user' } });
    renderWithProviders(<AppRouter />, { route: '/login', preloadedState: anon });
    await userEvent.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByRole('heading', { name: /hello, asha/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(authService.login).toHaveBeenCalledWith({ email: 'asha@example.com', password: 'secret123' });
  });

  test('register form enforces matching passwords', async () => {
    renderWithProviders(<AppRouter />, { route: '/register', preloadedState: anon });
    await userEvent.type(await screen.findByLabelText('Full name'), 'Asha Rao');
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'secret123');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'secret124');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(authService.register).not.toHaveBeenCalled();
  });

  test('future-phase modules render an honest planned page, not fake data', async () => {
    // Every menu item is built now, so the page is shown with a made-up one.
    renderWithProviders(<PlannedPage item={{ path: '/later', label: 'A later page', icon: () => null, phase: 12, module: 'Later' }} />, { preloadedState: authed });
    expect(await screen.findByRole('heading', { name: 'A later page' })).toBeInTheDocument();
    expect(screen.getByText(/Planned · Phase 12/)).toBeInTheDocument();
  });
});
