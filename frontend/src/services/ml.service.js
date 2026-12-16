import { api, requestWithMeta } from './api.js';

const enc = encodeURIComponent;

/** Module 4: ESG prediction (models trained and evaluated by the ML service; read-only here). */
export const predictionService = {
  overview: () => requestWithMeta(api.get('/esg/prediction')),
  estimates: () => requestWithMeta(api.get('/esg/prediction/estimates')),
  company: (symbol) => requestWithMeta(api.get(`/esg/prediction/company/${enc(symbol)}`)),
};

/** Module 5: greenwashing analysis (claims to review, never a verdict). */
export const greenwashingService = {
  overview: () => requestWithMeta(api.get('/greenwashing')),
  company: (symbol) => requestWithMeta(api.get(`/greenwashing/company/${enc(symbol)}`)),
  // Running three models on the text can take a while on a CPU server.
  check: (text, symbol) => requestWithMeta(api.post('/greenwashing/check', { text, ...(symbol ? { symbol } : {}) }, { timeout: 70000 })),
};

/** Modules 6 + 7: news sentiment and news impact (live headlines, matched to companies by ECONEX). */
export const newsService = {
  overview: (params = {}) => requestWithMeta(api.get('/news', { params })),
  company: (symbol) => requestWithMeta(api.get(`/news/company/${enc(symbol)}`)),
  models: () => requestWithMeta(api.get('/news/models')),
  feed: (params = {}) => requestWithMeta(api.get('/news/feed', { params })),
  sectors: (days) => requestWithMeta(api.get('/news/sectors', { params: { days } })),
  impact: () => requestWithMeta(api.get('/news/impact')),
  // The first call loads the model on the ML server, which can take a while.
  sentiment: (text, company) => requestWithMeta(api.post('/news/sentiment', { text, ...(company ? { company } : {}) }, { timeout: 70000 })),
};
