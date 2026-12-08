import { Router } from 'express';
import { AuthController } from './auth.controller';
import { validateRequest } from '../../middlewares/validation.middleware';
import { loginSchema } from './auth.validation';
import { jwtGuard } from '../../middlewares/auth.middleware';

const router = Router();
const controller = new AuthController();

/**
 * Public endpoint handling user credential checks.
 */
router.post('/login', validateRequest(loginSchema), controller.login);

/**
 * Protected endpoint terminating current session.
 */
router.post('/logout', jwtGuard, controller.logout);

export default router;
