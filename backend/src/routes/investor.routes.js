import { Router } from 'express';
import * as ctrl from '../controllers/recommendation.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { profileBody } from '../validators/investor.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/profile', ctrl.getProfile);
router.put('/profile', validate(profileBody, 'body'), ctrl.saveProfile);
router.delete('/profile', ctrl.deleteProfile);

export default router;
