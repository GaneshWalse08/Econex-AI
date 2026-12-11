import * as market from '../services/market.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const overview = async (_req, res) => send(res, await market.getOverview());
export const gainers = async (req, res) => send(res, await market.getSlice('gainers', req.validated.query.limit));
export const losers = async (req, res) => send(res, await market.getSlice('losers', req.validated.query.limit));
export const indices = async (_req, res) => send(res, await market.getIndices());
export const sectors = async (_req, res) => send(res, await market.getSlice('sectorPerformance', 50));
export const active = async (_req, res) => send(res, await market.getActive());
