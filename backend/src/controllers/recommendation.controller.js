import * as investor from '../services/investor.service.js';
import * as reco from '../services/recommendation.service.js';
import { ok } from '../utils/respond.js';

const send = (res, { data, meta }) => ok(res, data, meta);

export const getProfile = async (req, res) => send(res, await investor.getProfile(req.user._id));
export const saveProfile = async (req, res) => send(res, await investor.saveProfile(req.user._id, req.validated.body));
export const deleteProfile = async (req, res) => send(res, await investor.deleteProfile(req.user._id));
export const recommendations = async (req, res) => send(res, await reco.getRecommendations(req.user._id));
export const evaluation = async (_req, res) => send(res, await reco.getEvaluation());
