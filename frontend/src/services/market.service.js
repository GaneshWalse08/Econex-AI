import { api, requestWithMeta } from './api.js';

export const marketService = {
  overview: () => requestWithMeta(api.get('/market/overview')),
  gainers: (limit = 10) => requestWithMeta(api.get('/market/gainers', { params: { limit } })),
  losers: (limit = 10) => requestWithMeta(api.get('/market/losers', { params: { limit } })),
  indices: () => requestWithMeta(api.get('/market/indices')),
  sectors: () => requestWithMeta(api.get('/market/sectors')),
  active: () => requestWithMeta(api.get('/market/active-stocks')),
};
