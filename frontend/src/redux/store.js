import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice.js';

export const makeStore = (preloadedState) =>
  configureStore({ reducer: { auth: authReducer }, preloadedState });

export const store = makeStore();
