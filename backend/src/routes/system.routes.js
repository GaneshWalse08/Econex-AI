import { Router } from 'express';
import { health } from '../controllers/health.controller.js';
import { modelStatus } from '../controllers/system.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/health', health);
router.get('/system/models', requireAuth, modelStatus);

export default router;
