import { Router } from 'express';
import * as ctrl from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { accountLimiter, authLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { loginSchema, registerSchema } from '../validators/auth.validators.js';

const router = Router();

router.post('/register', authLimiter, validate(registerSchema), ctrl.register);
router.post('/login', authLimiter, validate(loginSchema), accountLimiter, ctrl.login);
router.post('/logout', ctrl.logout);
router.post('/logout-everywhere', requireAuth, ctrl.logoutEverywhere);
router.get('/me', requireAuth, ctrl.me);

export default router;
