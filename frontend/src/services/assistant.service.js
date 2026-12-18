import { api, requestWithMeta } from './api.js';

/** Module 10. An answer can need two tries with two AI services, and a sleeping free server needs about a minute to wake. */
export const assistantService = {
  status: () => requestWithMeta(api.get('/assistant/status', { timeout: 60000 })),
  ask: (body) => requestWithMeta(api.post('/assistant/ask', body, { timeout: 110000 })),
  chats: () => requestWithMeta(api.get('/assistant/chats')),
  chat: (id) => requestWithMeta(api.get(`/assistant/chats/${encodeURIComponent(id)}`)),
  remove: (id) => requestWithMeta(api.delete(`/assistant/chats/${encodeURIComponent(id)}`)),
  removeAll: () => requestWithMeta(api.delete('/assistant/chats')),
};
