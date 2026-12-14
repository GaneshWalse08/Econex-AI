import * as svc from '../services/greenwashing.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const overview = async (_req, res) => send(res, await svc.getOverview());
export const company = async (req, res) => send(res, await svc.getCompany(req.validated.params.symbol));
export const check = async (req, res) => send(res, await svc.check(req.validated.body));
