import * as companies from '../services/company.service.js';
import * as stocks from '../services/stock.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);
const sym = (req) => req.validated.params.symbol;

export const list = async (req, res) => send(res, await stocks.listStocks(req.validated.query));
export const detail = async (req, res) => send(res, await stocks.getStock(sym(req)));
export const history = async (req, res) => send(res, await stocks.getHistory(sym(req), req.validated.query.range));
export const fundamentals = async (req, res) => send(res, await stocks.getFundamentals(sym(req)));
export const financials = async (req, res) => send(res, await stocks.getFinancials(sym(req)));
export const overview = async (req, res) => send(res, await companies.getOverview(sym(req)));
export const profile = async (req, res) => send(res, await companies.getProfile(sym(req)));
export const peers = async (req, res) => send(res, await companies.getPeers(sym(req)));
export const technicals = async (req, res) => send(res, await stocks.getTechnicals(sym(req), req.validated.query.range));
export const benchmark = async (req, res) => send(res, await stocks.getBenchmark(sym(req), req.validated.query.range));
