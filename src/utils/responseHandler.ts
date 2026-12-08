import { Response } from 'express';
import { HttpStatusType } from '../constants/httpStatusCodes';

interface SuccessResponseParams<T = any> {
  res: Response;
  statusCode: HttpStatusType;
  message: string;
  data?: T;
}

interface ErrorResponseParams {
  res: Response;
  statusCode: HttpStatusType;
  message: string;
  error?: any;
}

export class ResponseHandler {
  /**
   * Sends a standardized success response with success: true.
   */
  static success<T = any>(
    res: Response,
    message: string,
    data: T = null as any,
    statusCode: HttpStatusType = 200
  ): Response {
    const body: Record<string, any> = {
      success: true,
      statusCode,
      message,
    };

    if (data !== null && data !== undefined) {
      body.data = data;
    }

    return res.status(statusCode).json(body);
  }

  /**
   * Sends a standardized error response with success: false.
   */
  static error(
    res: Response,
    message: string,
    error: any = null,
    statusCode: HttpStatusType = 500
  ): Response {
    const body: Record<string, any> = {
      success: false,
      statusCode,
      message,
    };

    if (error !== null && error !== undefined) {
      body.error = error;
    }

    return res.status(statusCode).json(body);
  }
}
