import { Router } from 'express';
import authRoutes from './auth.routes.js';
import systemRoutes from './system.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/', systemRoutes);
// Phase 2+: market, stocks, esg, news, investor, recommendations, portfolios, ...

export default router;
