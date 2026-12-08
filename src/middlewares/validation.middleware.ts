import { Request, Response, NextFunction } from 'express';
import { Schema } from 'joi';
import { BadRequestError } from '../errors/appError';

interface ValidationSchema {
  body?: Schema;
  query?: Schema;
  params?: Schema;
}

/**
 * Reusable schema validation middleware that inspects and filters body, query, and params objects.
 */
export const validateRequest = (schemas: ValidationSchema) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const targets: ('body' | 'query' | 'params')[] = ['body', 'query', 'params'];

    for (const target of targets) {
      const schema = schemas[target];
      if (schema) {
        const { error, value } = schema.validate(req[target], {
          abortEarly: false,
          stripUnknown: true, // Prevents mass assignment by stripping out properties not present in the Joi schema
        });

        if (error) {
          const detailMessages = error.details.map((detail) => detail.message).join(', ');
          return next(
            new BadRequestError(`Validation failed for request ${target}: ${detailMessages}`)
          );
        }

        // Reassign sanitized and verified value back to the request structure
        req[target] = value;
      }
    }

    next();
  };
};
