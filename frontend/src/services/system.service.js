import { api, request } from './api.js';

export const systemService = {
  health: () => request(api.get('/health')),
  models: () => request(api.get('/system/models')),
};
