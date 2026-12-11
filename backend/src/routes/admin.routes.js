import { Router } from 'express';
import * as ctrl from '../controllers/admin.controller.js';
import { authorize, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { jobParam } from '../validators/market.validators.js';

const router = Router();
router.use(requireAuth, authorize('admin'));

router.post('/jobs/:job', validate(jobParam, 'params'), ctrl.triggerJob);
router.get('/data-sources', ctrl.dataSources);

export default router;
