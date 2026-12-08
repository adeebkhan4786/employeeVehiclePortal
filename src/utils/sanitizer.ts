import { Request, Response, NextFunction } from 'express';

/**
 * Deep recursive string sanitization to filter HTML tags, JavaScript protocols, and DOM action callbacks.
 */
export const sanitizeData = (input: any): any => {
  if (input === null || input === undefined) {
    return input;
  }

  if (typeof input === 'string') {
    return input
      .replace(/<[^>]*>/g, '') // Remove standard HTML tag sequences
      .replace(/javascript:/gi, '') // Block inline JS uri executing commands
      .replace(/onerror/gi, '') // Scrub typical XSS handlers
      .replace(/onload/gi, '')
      .replace(/onclick/gi, '')
      .replace(/onmouseover/gi, '')
      .trim();
  }

  if (Array.isArray(input)) {
    return input.map((item) => sanitizeData(item));
  }

  if (typeof input === 'object' && !(input instanceof Date)) {
    const sanitized: Record<string, any> = {};
    for (const key of Object.keys(input)) {
      sanitized[key] = sanitizeData(input[key]);
    }
    return sanitized;
  }

  return input;
};

/**
 * Middleware that automatically sanitizes express request components (body, query, params)
 */
export const sanitizeMiddleware = (req: Request, _res: Response, next: NextFunction): void => {
  if (req.body) {
    req.body = sanitizeData(req.body);
  }
  if (req.query) {
    req.query = sanitizeData(req.query);
  }
  if (req.params) {
    req.params = sanitizeData(req.params);
  }
  next();
};
