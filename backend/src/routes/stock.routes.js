import { Router } from 'express';
import * as ctrl from '../controllers/stock.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { historyQuery, listStocksQuery, symbolParam, technicalsQuery } from '../validators/market.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/', validate(listStocksQuery, 'query'), ctrl.list);
router.get('/:symbol', validate(symbolParam, 'params'), ctrl.detail);
router.get('/:symbol/history', validate(symbolParam, 'params'), validate(historyQuery, 'query'), ctrl.history);
router.get('/:symbol/benchmark', validate(symbolParam, 'params'), validate(historyQuery, 'query'), ctrl.benchmark);
router.get('/:symbol/fundamentals', validate(symbolParam, 'params'), ctrl.fundamentals);
router.get('/:symbol/financials', validate(symbolParam, 'params'), ctrl.financials);
router.get('/:symbol/overview', validate(symbolParam, 'params'), ctrl.overview);
router.get('/:symbol/profile', validate(symbolParam, 'params'), ctrl.profile);
router.get('/:symbol/peers', validate(symbolParam, 'params'), ctrl.peers);
router.get('/:symbol/technicals', validate(symbolParam, 'params'), validate(technicalsQuery, 'query'), ctrl.technicals);

export default router;
