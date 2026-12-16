import { Router } from 'express';
import * as ctrl from '../controllers/news.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { mlLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { symbolParam } from '../validators/market.validators.js';
import { feedQuery, overviewQuery, sectorsQuery, sentimentBody } from '../validators/news.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/', validate(overviewQuery, 'query'), ctrl.overview);
router.get('/feed', validate(feedQuery, 'query'), ctrl.feed);
router.get('/sectors', validate(sectorsQuery, 'query'), ctrl.sectors);
router.get('/models', ctrl.models);
router.get('/impact', ctrl.impact);
router.get('/company/:symbol', validate(symbolParam, 'params'), ctrl.company);
router.post('/sentiment', mlLimiter, validate(sentimentBody, 'body'), ctrl.sentiment);

export default router;
