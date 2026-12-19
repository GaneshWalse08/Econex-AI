import { Router } from 'express';
import adminRoutes from './admin.routes.js';
import assistantRoutes from './assistant.routes.js';
import authRoutes from './auth.routes.js';
import esgRoutes from './esg.routes.js';
import greenwashingRoutes from './greenwashing.routes.js';
import investorRoutes from './investor.routes.js';
import modelsRoutes from './models.routes.js';
import newsRoutes from './news.routes.js';
import portfolioRoutes from './portfolio.routes.js';
import marketRoutes from './market.routes.js';
import recommendationRoutes from './recommendation.routes.js';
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
router.use('/news', newsRoutes);
router.use('/investor', investorRoutes);
router.use('/recommendations', recommendationRoutes);
router.use('/portfolios', portfolioRoutes);
router.use('/assistant', assistantRoutes);
router.use('/models', modelsRoutes);
router.use('/admin', adminRoutes);
router.use('/', systemRoutes);

export default router;
