import { Router } from 'express';
import * as ctrl from '../controllers/assistant.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { assistantLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { askBody, idParam } from '../validators/assistant.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/status', ctrl.status);
router.post('/ask', assistantLimiter, validate(askBody, 'body'), ctrl.ask);
router.get('/chats', ctrl.list);
router.delete('/chats', ctrl.removeAll);
router.get('/chats/:id', validate(idParam, 'params'), ctrl.detail);
router.delete('/chats/:id', validate(idParam, 'params'), ctrl.remove);

export default router;
