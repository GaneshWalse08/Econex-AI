import { Router } from 'express';
import * as ctrl from '../controllers/recommendation.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', ctrl.recommendations);
router.get('/evaluation', ctrl.evaluation);

export default router;
