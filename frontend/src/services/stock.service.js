import { api, requestWithMeta } from './api.js';

const enc = encodeURIComponent; // symbols like M&M and ^NSEI must be URL-encoded

export const stockService = {
  list: (params) => requestWithMeta(api.get('/stocks', { params })),
  detail: (symbol) => requestWithMeta(api.get(`/stocks/${enc(symbol)}`)),
  history: (symbol, range) => requestWithMeta(api.get(`/stocks/${enc(symbol)}/history`, { params: { range } })),
  technicals: (symbol, range) => requestWithMeta(api.get(`/stocks/${enc(symbol)}/technicals`, { params: { range } })),
  financials: (symbol) => requestWithMeta(api.get(`/stocks/${enc(symbol)}/financials`)),
  overview: (symbol) => requestWithMeta(api.get(`/stocks/${enc(symbol)}/overview`)),
  profile: (symbol) => requestWithMeta(api.get(`/stocks/${enc(symbol)}/profile`)),
  benchmark: (symbol, range) => requestWithMeta(api.get(`/stocks/${enc(symbol)}/benchmark`, { params: { range } })),
  peers: (symbol) => requestWithMeta(api.get(`/stocks/${enc(symbol)}/peers`)),
};
