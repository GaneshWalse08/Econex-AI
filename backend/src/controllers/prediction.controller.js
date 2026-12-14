import * as svc from '../services/prediction.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const overview = async (_req, res) => send(res, await svc.getOverview());
export const estimates = async (_req, res) => send(res, await svc.getEstimates());
export const company = async (req, res) => send(res, await svc.getCompanyPrediction(req.validated.params.symbol));
