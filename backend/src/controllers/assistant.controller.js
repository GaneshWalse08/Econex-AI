import * as assistant from '../services/assistant.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const status = async (_req, res) => send(res, await assistant.getStatus());
export const ask = async (req, res) => send(res, await assistant.ask(req.user._id, req.validated.body));
export const list = async (req, res) => send(res, await assistant.listChats(req.user._id));
export const detail = async (req, res) => send(res, await assistant.getChat(req.user._id, req.validated.params.id));
export const remove = async (req, res) => send(res, await assistant.deleteChat(req.user._id, req.validated.params.id));
export const removeAll = async (req, res) => send(res, await assistant.deleteAllChats(req.user._id));
