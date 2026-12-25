import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { authService } from '../../services/auth.service.js';

/**
 * status: 'idle' (not checked yet) | 'checking' | 'authenticated' | 'anonymous'
 * Protected routes wait while status is idle/checking, so a refresh never flashes the login page.
 */
const initialState = { user: null, status: 'idle', error: null, submitting: false, notice: null };
export const SESSION_ENDED = 'Your sign-in has ended. Please sign in again to continue.';

export const fetchCurrentUser = createAsyncThunk('auth/me', async (_, { rejectWithValue }) => {
  try {
    return (await authService.me()).user;
  } catch (e) {
    return rejectWithValue(e);
  }
});

export const login = createAsyncThunk('auth/login', async (body, { rejectWithValue }) => {
  try {
    return (await authService.login(body)).user;
  } catch (e) {
    return rejectWithValue(e);
  }
});

export const register = createAsyncThunk('auth/register', async (body, { rejectWithValue }) => {
  try {
    return (await authService.register(body)).user;
  } catch (e) {
    return rejectWithValue(e);
  }
});

export const logout = createAsyncThunk('auth/logout', async () => {
  try {
    await authService.logout();
  } catch {
    /* clear local state even if the network call fails */
  }
});

/** Unlike logout this must not pretend: if the server could not do it, the other devices are still logged in. */
export const logoutEverywhere = createAsyncThunk('auth/logoutEverywhere', async (_, { rejectWithValue }) => {
  try {
    return await authService.logoutEverywhere();
  } catch (e) {
    return rejectWithValue(e);
  }
});

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    clearAuthError: (state) => { state.error = null; state.notice = null; },
    /** The server no longer knows the session: back to the sign-in page, with the reason. */
    sessionEnded: (state) => {
      if (state.status !== 'authenticated') return;
      state.user = null;
      state.status = 'anonymous';
      state.notice = SESSION_ENDED;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCurrentUser.pending, (s) => { s.status = 'checking'; })
      .addCase(fetchCurrentUser.fulfilled, (s, a) => { s.user = a.payload; s.status = 'authenticated'; })
      .addCase(fetchCurrentUser.rejected, (s) => { s.user = null; s.status = 'anonymous'; })
      .addCase(logout.fulfilled, (s) => { s.user = null; s.status = 'anonymous'; })
      .addCase(logoutEverywhere.fulfilled, (s) => { s.user = null; s.status = 'anonymous'; });

    for (const thunk of [login, register]) {
      builder
        .addCase(thunk.pending, (s) => { s.submitting = true; s.error = null; })
        .addCase(thunk.fulfilled, (s, a) => { s.submitting = false; s.user = a.payload; s.status = 'authenticated'; s.notice = null; })
        .addCase(thunk.rejected, (s, a) => { s.submitting = false; s.error = a.payload ?? { message: 'Something went wrong' }; });
    }
  },
});

export const { clearAuthError, sessionEnded } = authSlice.actions;
export const selectAuth = (state) => state.auth;
export default authSlice.reducer;
