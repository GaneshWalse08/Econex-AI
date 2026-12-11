import { Router } from 'express';
import adminRoutes from './admin.routes.js';
import authRoutes from './auth.routes.js';
import marketRoutes from './market.routes.js';
import stockRoutes from './stock.routes.js';
import systemRoutes from './system.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/market', marketRoutes);
router.use('/stocks', stockRoutes);
router.use('/admin', adminRoutes);
router.use('/', systemRoutes);
// Phase 3+: esg, news, investor, recommendations, portfolios, ...

export default router;
