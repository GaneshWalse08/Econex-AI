import { configureStore } from '@reduxjs/toolkit';
import { onSignedOut } from '../services/api.js';
import authReducer, { sessionEnded } from './slices/authSlice.js';

export const makeStore = (preloadedState) =>
  configureStore({ reducer: { auth: authReducer }, preloadedState });

export const store = makeStore();
onSignedOut(() => store.dispatch(sessionEnded()));
