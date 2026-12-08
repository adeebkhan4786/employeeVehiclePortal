import Joi from 'joi';

/**
 * Joi verification rules enforcing request constraints for login credentials.
 */
export const loginSchema = {
  body: Joi.object({
    email: Joi.string().trim().lowercase().email().required().messages({
      'any.required': 'Email is required.',
      'string.empty': 'Email cannot be empty.',
      'string.email': 'Please provide a valid email address.',
    }),
    password: Joi.string().required().min(6).messages({
      'any.required': 'Password is required.',
      'string.min': 'Password must be at least 6 characters long.',
      'string.empty': 'Password cannot be empty.',
    }),
  }),
};

export default loginSchema;
