import { api, request } from './api.js';

export const authService = {
  register: (body) => request(api.post('/auth/register', body)),
  login: (body) => request(api.post('/auth/login', body)),
  logout: () => request(api.post('/auth/logout')),
  me: () => request(api.get('/auth/me')),
};
