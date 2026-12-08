import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { config } from '../../config';
import { UserRepository } from '../user/user.repository';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../../errors/appError';
import { logsService } from '../logs/logs.service';
import { IUser } from '../user/user.interface';
import { logger } from '../../utils/logger';
import { sendMail } from '../../utils/mailer';

/**
 * Authentication service managing credential validation, JWT access token generation, and logout auditing.
 */
export class AuthService {
  private userRepository: UserRepository;

  constructor() {
    this.userRepository = new UserRepository();
  }

  /**
   * Generates a random password using firstName + 4 random digits (matching AdminService.createUser).
   * Example: "Rock" -> "Rock8761"
   */
  private generateRandomPassword(name: string): string {
    const firstName = (name || 'User').trim().split(' ')[0];
    const randomDigits = Math.floor(1000 + Math.random() * 9000); // 4-digit random number
    return `${firstName}${randomDigits}`;
  }

  /**
   * Issues short-lived access authorization JWT containing user_id, role_id, and role_name.
   */
  private generateAccessToken(user: IUser): string {
    return jwt.sign(
      {
        user_id: user.user_id,
        role_id: user.role_id,
        role_name: user.role_name,
      },
      config.jwt.accessSecret,
      { expiresIn: config.jwt.accessExpiration as any }
    );
  }


  /**
   * Validates email and password credentials, signs an access token, and writes audit logs.
   */
  public async login(
    email: string,
    passwordPlain: string,
    ipAddress?: string
  ): Promise<{ user: Omit<IUser, 'password' | 'refresh_token'>; accessToken: string }> {
    logger.info(`Login attempt for email: ${email}`);

    // Look up user by email
    const user = await this.userRepository.findByEmail(email);

    if (!user || !user.password) {
      logger.warn(`Login failed - user not found for email: ${email}`);
      await logsService.logActivity({
        user_id: null,
        action: 'LOGIN_FAILURE',
        module: 'auth',
        api: 'login',
        description: `Failed login attempt - user not found for email: ${email}`,
        employee_id: null,
      });
      throw new UnauthorizedError('Invalid email or password.');
    }

    const userId = user.user_id ?? null;
    const userEmail = user.user_email ?? email;

    // Securely compare bcrypt hash strings
    const isPasswordValid = await bcrypt.compare(passwordPlain, user.password);
    if (!isPasswordValid) {
      logger.warn(`Login failed - invalid password for email: ${email}`);
      await logsService.logActivity({
        user_id: userId,
        action: 'LOGIN_FAILURE',
        module: 'auth',
        api: 'login',
        description: `Failed login attempt - invalid password for email: ${email}`,
        employee_id: null,
      });
      throw new UnauthorizedError('Invalid email or password.');
    }

    const accessToken = this.generateAccessToken(user);

    // Log successful session creation
    logger.info(`Login successful for user: ${userEmail} (ID: ${userId})`);
    await logsService.logActivity({
      user_id: userId,
      action: 'LOGIN_SUCCESS',
      module: 'auth',
      api: 'login',
      description: `User "${userEmail}" successfully logged in.`,
      employee_id: null,
    });

    // Remove sensitive attributes from return payload
    const { password, ...safeUser } = user;

    return {
      user: safeUser,
      accessToken,
    };
  }

  /**
   * Logs a user out and writes audit trail.
   */
  public async logout(user_id: number, ipAddress?: string): Promise<void> {
    logger.info(`Logout for user ID: ${user_id}`);
    await logsService.logActivity({
      user_id: user_id,
      action: 'LOGOUT_SUCCESS',
      module: 'auth',
      api: 'logout',
      description: `User successfully logged out.`,
      employee_id: null,
    });
  }
}
