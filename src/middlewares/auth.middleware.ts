import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { UnauthorizedError, ForbiddenError } from '../errors/appError';
import { UserRepository } from '../modules/user/user.repository';
import { catchAsync } from '../utils/catchAsync';

// Extend Express Request namespace to cleanly attach user context
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        email: string;
        role_id: string;
        role_name?: string;
        company_code?: string;
        company_name?: string;
        department?: string;
      };
    }
  }
}

interface DecodedToken {
  user_id: number;
  username?: string;
  role?: string;
  role_id?: string | number;
  role_name?: string;
}

const userRepository = new UserRepository();

/**
 * Intercepts requests, validates Bearer JWT access tokens, and builds the Express request user context.
 */
export const jwtGuard = catchAsync(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Access denied. Missing or malformed authentication token.');
  }

  const token = authHeader.split(' ')[1];

  let decoded: DecodedToken;
  try {
    decoded = jwt.verify(token, config.jwt.accessSecret) as DecodedToken;
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      throw new UnauthorizedError('Access token has expired. Please request a new token.');
    }
    throw new UnauthorizedError('Access token is invalid or corrupt.');
  }

  if (!decoded || !decoded.user_id) {
    throw new UnauthorizedError('Access token payload is missing user identity.');
  }

  // Retrieve active user from database to ensure account is active (not soft deleted)
  const user = await userRepository.findUserById(decoded.user_id);
  if (!user) {
    throw new UnauthorizedError('User account associated with this token is not active or has been removed.');
  }

  const userId = user.user_id;
  if (!userId) {
    throw new UnauthorizedError('User account associated with this token is invalid.');
  }

  req.user = {
    id: userId,
    email: user.user_email  ?? '',
    role_id: String(decoded.role_id ?? user.role_id ?? 'user'),
    role_name: decoded.role_name ?? user.role_name,
    company_code: user.company_code,
    company_name: user.company_name,
    department: user.department,
  };

  next();
});

/**
 * Access-control guard checking req.user against permitted security role lists.
 */
export const roleGuard = (allowedRoles: string[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication is required to access this endpoint.'));
    }

    if (!allowedRoles.includes(req.user.role_id)) {
      return next(new ForbiddenError('Access denied. You do not possess the required privilege level.'));
    }

    next();
  };
};

/**
 * Access-control guard checking req.user.role_name (from JWT token) against permitted role names.
 */
export const roleNameGuard = (allowedRoleNames: string[]) => {
  const normalizedAllowed = allowedRoleNames.map((role) => role.trim().toLowerCase());

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication is required to access this endpoint.'));
    }

    const userRoleName = req.user.role_name?.trim().toLowerCase();
    if (!userRoleName || !normalizedAllowed.includes(userRoleName)) {
      return next(
        new ForbiddenError(
          `Access denied. Only ${allowedRoleNames.join(', ')} can perform this action.`
        )
      );
    }

    next();
  };
};
