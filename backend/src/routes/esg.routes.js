import { Router } from 'express';
import * as ctrl from '../controllers/esg.controller.js';
import * as prediction from '../controllers/prediction.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { compareQuery, rankingsQuery, reliabilityQuery } from '../validators/esg.validators.js';
import { symbolParam } from '../validators/market.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/rankings', validate(rankingsQuery, 'query'), ctrl.rankings);
router.get('/reliability', validate(reliabilityQuery, 'query'), ctrl.reliability);
router.get('/methodology', ctrl.methodology);
router.get('/methods', ctrl.methods);
router.get('/sectors', ctrl.sectors);
router.get('/compare', validate(compareQuery, 'query'), ctrl.compare);
router.get('/company/:symbol', validate(symbolParam, 'params'), ctrl.company);
// Module 4: ESG prediction
router.get('/prediction', prediction.overview);
router.get('/prediction/estimates', prediction.estimates);
router.get('/prediction/company/:symbol', validate(symbolParam, 'params'), prediction.company);

export default router;
