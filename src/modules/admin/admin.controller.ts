import { Request, Response } from 'express';
import { HttpStatus } from '../../constants/httpStatusCodes';
import { Messages } from '../../constants/messages';
import { catchAsync } from '../../utils/catchAsync';
import { ResponseHandler } from '../../utils/responseHandler';
import { AdminService } from './admin.service';

/**
 * AdminController handling HTTP requests for administrative endpoints.
 */
export class AdminController {
  private adminService: AdminService;

  constructor() {
    this.adminService = new AdminService();
  }

  /**
   * Adds employees either via bulk Excel (.xlsx/.csv) upload or manual JSON payload.
   * POST /api/v1/admin/addEmployees
   */
  public addEmployees = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const createdBy = req.user?.id ?? null;

    const uploadedFile =
      req.file ||
      (Array.isArray(req.files) && req.files.length > 0 ? req.files[0] : undefined);

    if (uploadedFile) {
      const result = await this.adminService.addEmployeesBulkFromExcel(uploadedFile, createdBy);
      ResponseHandler.success(
        res,
        Messages.ADMIN.EMPLOYEES_ADDED_BULK,
        result,
        HttpStatus.CREATED
      );
      return;
    }

    const result = await this.adminService.addEmployeesManual(req.body, createdBy);
    ResponseHandler.success(
      res,
      Messages.ADMIN.EMPLOYEES_ADDED_MANUAL,
      result,
      HttpStatus.CREATED
    );
  });
}
