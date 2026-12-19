import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getModels } from '../services/models.service.js';
import { ok } from '../utils/respond.js';

const router = Router();

router.get('/', requireAuth, async (_req, res) => ok(res, await getModels()));

export default router;
