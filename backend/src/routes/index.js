import { Router } from 'express';
import adminRoutes from './admin.routes.js';
import authRoutes from './auth.routes.js';
import esgRoutes from './esg.routes.js';
import greenwashingRoutes from './greenwashing.routes.js';
import marketRoutes from './market.routes.js';
import stockRoutes from './stock.routes.js';
import systemRoutes from './system.routes.js';
import watchlistRoutes from './watchlist.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/market', marketRoutes);
router.use('/stocks', stockRoutes);
router.use('/esg', esgRoutes);
router.use('/watchlist', watchlistRoutes);
router.use('/greenwashing', greenwashingRoutes);
router.use('/admin', adminRoutes);
router.use('/', systemRoutes);
// Phase 5+: news, recommendations, portfolios, assistant

export default router;
