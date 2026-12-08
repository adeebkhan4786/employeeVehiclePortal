import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/appError';
import { ResponseHandler } from '../utils/responseHandler';
import { logger } from '../utils/logger';
import { config } from '../config';

/**
 * Standard central error processing middleware to unify API failure formats and sanitize details in production.
 */
export const errorMiddleware = (
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let errorPayload: any = null;

  // Log complete trace for operational and unexpected errors
  logger.error(`${req.method} ${req.path} - Fail: ${err.message}`, {
    stack: err.stack,
    statusCode,
  });

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
  } else {
    // Unexpected error types (e.g. database disconnect, parser failure)
    if (config.env === 'development') {
      errorPayload = {
        name: err.name,
        stack: err.stack,
        details: err.toString(),
      };
    } else {
      // message = 'An unexpected error occurred on the server. Please contact support.';
       errorPayload = {
        name: err.name,
        stack: err.stack,
        details: err.toString(),
      };
    }
  }

  ResponseHandler.error(res, message, errorPayload, statusCode);
};
