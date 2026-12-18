import { api, requestWithMeta } from './api.js';

/** Module 9: build, suggest, save and follow portfolios. Building reads years of prices, so it gets a longer timeout. */
export const portfolioService = {
  optimize: (body) => requestWithMeta(api.post('/portfolios/optimize', body, { timeout: 70000 })),
  suggest: (body) => requestWithMeta(api.post('/portfolios/suggest', body, { timeout: 70000 })),
  drafts: () => requestWithMeta(api.get('/portfolios/drafts', { timeout: 70000 })),
  evaluation: () => requestWithMeta(api.get('/portfolios/evaluation')),
  list: () => requestWithMeta(api.get('/portfolios')),
  get: (id) => requestWithMeta(api.get(`/portfolios/${id}`, { timeout: 35000 })),
  create: (body) => requestWithMeta(api.post('/portfolios', body, { timeout: 35000 })),
  update: (id, body) => requestWithMeta(api.patch(`/portfolios/${id}`, body, { timeout: 35000 })),
  remove: (id) => requestWithMeta(api.delete(`/portfolios/${id}`)),
  improve: (id, body) => requestWithMeta(api.post(`/portfolios/${id}/improve`, body, { timeout: 70000 })),
};
