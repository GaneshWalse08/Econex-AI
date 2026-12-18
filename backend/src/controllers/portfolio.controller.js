import * as pf from '../services/portfolio.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const list = async (req, res) => send(res, await pf.list(req.user._id));
export const detail = async (req, res) => send(res, await pf.detail(req.user._id, req.validated.params.id));
export const create = async (req, res) => send(res, await pf.create(req.user._id, req.validated.body));
export const update = async (req, res) => send(res, await pf.update(req.user._id, req.validated.params.id, req.validated.body));
export const remove = async (req, res) => send(res, await pf.remove(req.user._id, req.validated.params.id));
export const optimize = async (req, res) => send(res, await pf.optimize(req.validated.body));
export const suggest = async (req, res) => send(res, await pf.suggest(req.user._id, req.validated.body));
export const drafts = async (_req, res) => send(res, await pf.drafts());
export const improve = async (req, res) => send(res, await pf.improve(req.user._id, req.validated.params.id, req.validated.body));
export const evaluation = async (_req, res) => send(res, await pf.evaluation());
