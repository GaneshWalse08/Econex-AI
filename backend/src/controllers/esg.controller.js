import * as esg from '../services/esg.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const rankings = async (req, res) => send(res, await esg.getRankings(req.validated.query));
export const company = async (req, res) => send(res, await esg.getCompany(req.validated.params.symbol));
export const reliability = async (req, res) => send(res, await esg.getReliability(req.validated.query));
export const methodology = async (_req, res) => send(res, await esg.getMethodology());
export const methods = async (_req, res) => send(res, await esg.getMethodComparison());
export const sectors = async (_req, res) => send(res, await esg.getSectorSummary());
export const compare = async (req, res) => send(res, await esg.getComparison(req.validated.query.symbols));
