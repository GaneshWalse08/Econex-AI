import { Router } from 'express';
import * as ctrl from '../controllers/watchlist.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { symbolParam } from '../validators/market.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/', ctrl.list);
router.post('/', validate(symbolParam, 'body'), ctrl.add);
router.delete('/:symbol', validate(symbolParam, 'params'), ctrl.remove);

export default router;
