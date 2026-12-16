import * as svc from '../services/news.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const overview = async (req, res) => send(res, await svc.getOverview(req.validated.query));
export const feed = async (req, res) => send(res, await svc.getFeed(req.validated.query));
export const sectors = async (req, res) => send(res, await svc.getSectorImpact(req.validated.query));
export const company = async (req, res) => send(res, await svc.getCompany(req.validated.params.symbol));
export const models = async (_req, res) => send(res, await svc.getModels());
export const impact = async (_req, res) => send(res, await svc.getImpact());
export const sentiment = async (req, res) => send(res, await svc.sentiment(req.validated.body));
