import { Router } from 'express';
import * as ctrl from '../controllers/portfolio.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { mlLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { createBody, idParam, improveBody, optimizeBody, suggestBody, updateBody } from '../validators/portfolio.validators.js';

const router = Router();
router.use(requireAuth);

// Fixed paths before /:id
router.post('/optimize', mlLimiter, validate(optimizeBody, 'body'), ctrl.optimize);
router.post('/suggest', mlLimiter, validate(suggestBody, 'body'), ctrl.suggest);
router.get('/drafts', mlLimiter, ctrl.drafts);
router.get('/evaluation', ctrl.evaluation);
router.get('/', ctrl.list);
router.post('/', validate(createBody, 'body'), ctrl.create);
router.get('/:id', validate(idParam, 'params'), ctrl.detail);
router.patch('/:id', validate(idParam, 'params'), validate(updateBody, 'body'), ctrl.update);
router.delete('/:id', validate(idParam, 'params'), ctrl.remove);
router.post('/:id/improve', mlLimiter, validate(idParam, 'params'), validate(improveBody, 'body'), ctrl.improve);

export default router;
