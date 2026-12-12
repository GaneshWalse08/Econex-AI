import { api, requestWithMeta } from './api.js';

const enc = encodeURIComponent;

export const watchlistService = {
  list: () => requestWithMeta(api.get('/watchlist')),
  add: (symbol) => requestWithMeta(api.post('/watchlist', { symbol })),
  remove: (symbol) => requestWithMeta(api.delete(`/watchlist/${enc(symbol)}`)),
};
