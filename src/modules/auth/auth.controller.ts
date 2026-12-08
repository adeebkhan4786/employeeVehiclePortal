import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { ResponseHandler } from '../../utils/responseHandler';
import { Messages } from '../../constants/messages';
import { catchAsync } from '../../utils/catchAsync';

/**
 * Controller mapping HTTP operations to domain auth handlers, wrapping operations in catchAsync hooks.
 */
export class AuthController {
  private authService: AuthService;

  constructor() {
    this.authService = new AuthService();
  }

  public login = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const { email, password } = req.body;
    const ipAddress = req.ip || req.socket.remoteAddress;

    const result = await this.authService.login(email, password, ipAddress);

    ResponseHandler.success(res, Messages.AUTH.LOGIN_SUCCESS, result);
  });


  /**
   * Terminates active session.
   */
  public logout = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const user_id = req.user!.id;
    const ipAddress = req.ip || req.socket.remoteAddress;

    await this.authService.logout(user_id, ipAddress);

    ResponseHandler.success(res, Messages.AUTH.LOGOUT_SUCCESS, null);
  });
}
