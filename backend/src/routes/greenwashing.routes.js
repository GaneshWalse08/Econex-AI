import { Router } from 'express';
import * as ctrl from '../controllers/greenwashing.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { mlLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { checkBody } from '../validators/greenwashing.validators.js';
import { symbolParam } from '../validators/market.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/', ctrl.overview);
router.get('/company/:symbol', validate(symbolParam, 'params'), ctrl.company);
router.post('/check', mlLimiter, validate(checkBody, 'body'), ctrl.check);

export default router;
