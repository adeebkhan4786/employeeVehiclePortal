import { Router } from 'express';
import { CommonController } from './common.controller';
import { jwtGuard } from '../../middlewares/auth.middleware';

const router = Router();
const controller = new CommonController();

/**
 * Fetches all active roles. Requires a valid JWT session.
 */
router.get('/roles', controller.getRoles);

/**
 * Fetches all active departments. Requires a valid JWT session.
 */
router.get('/departments', controller.getDepartments);

/**
 * Fetches all active companies. Requires a valid JWT session.
 */
router.get('/companies', controller.getCompanies);

export default router;
