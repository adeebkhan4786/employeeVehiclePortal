import rateLimit from 'express-rate-limit';
import { config } from '../config';
import { ResponseHandler } from '../utils/responseHandler';
import { Messages } from '../constants/messages';

/**
 * Standard security rate limiting mechanism applied globally to protect routes from DDoS and spam scripts.
 */
export const rateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  standardHeaders: true, // Enforce standard RFC-compliant headers
  legacyHeaders: false, // Retain cleaner footprints without old non-standard headers
  handler: (_req, res): void => {
    ResponseHandler.error(
      res,
      Messages.SERVER.RATE_LIMIT,
      null,
      429
    );
  },
});
