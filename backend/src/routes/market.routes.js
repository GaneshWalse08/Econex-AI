import { Router } from 'express';
import * as ctrl from '../controllers/market.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { limitQuery } from '../validators/market.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/overview', ctrl.overview);
router.get('/gainers', validate(limitQuery, 'query'), ctrl.gainers);
router.get('/losers', validate(limitQuery, 'query'), ctrl.losers);
router.get('/indices', ctrl.indices);
router.get('/sectors', ctrl.sectors);
router.get('/active-stocks', ctrl.active);

export default router;
