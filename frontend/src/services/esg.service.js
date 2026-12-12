import { api, requestWithMeta } from './api.js';

const enc = encodeURIComponent;

export const esgService = {
  rankings: (params) => requestWithMeta(api.get('/esg/rankings', { params })),
  reliability: (params) => requestWithMeta(api.get('/esg/reliability', { params })),
  company: (symbol) => requestWithMeta(api.get(`/esg/company/${enc(symbol)}`)),
  methodology: () => requestWithMeta(api.get('/esg/methodology')),
  methods: () => requestWithMeta(api.get('/esg/methods')),
  sectors: () => requestWithMeta(api.get('/esg/sectors')),
  compare: (symbols) => requestWithMeta(api.get('/esg/compare', { params: { symbols: symbols.join(',') } })),
};
