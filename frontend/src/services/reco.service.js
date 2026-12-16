import { api, requestWithMeta } from './api.js';

/** Module 8: the user's investor profile and the suggestions based on it. */
export const investorService = {
  get: () => requestWithMeta(api.get('/investor/profile')),
  save: (profile) => requestWithMeta(api.put('/investor/profile', profile)),
  remove: () => requestWithMeta(api.delete('/investor/profile')),
};

export const recoService = {
  list: () => requestWithMeta(api.get('/recommendations', { timeout: 25000 })),
  evaluation: () => requestWithMeta(api.get('/recommendations/evaluation')),
};
