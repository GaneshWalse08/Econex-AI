import * as wl from '../services/watchlist.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const list = async (req, res) => send(res, await wl.getWatchlist(req.user._id));
export const add = async (req, res) => send(res, await wl.addToWatchlist(req.user._id, req.validated.body.symbol));
export const remove = async (req, res) => send(res, await wl.removeFromWatchlist(req.user._id, req.validated.params.symbol));
