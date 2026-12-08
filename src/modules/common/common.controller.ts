import { Request, Response } from 'express';
import { CommonService } from './common.service';
import { ResponseHandler } from '../../utils/responseHandler';
import { Messages } from '../../constants/messages';
import { catchAsync } from '../../utils/catchAsync';

/**
 * CommonController mapping HTTP operations to shared domain handlers,
 * wrapping operations in catchAsync hooks.
 */
export class CommonController {
  private commonService: CommonService;

  constructor() {
    this.commonService = new CommonService();
  }

  /**
   * Fetches all active roles from the roles table.
   * GET /api/v1/common/roles
   */
  public getRoles = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const roles = await this.commonService.getActiveRoles();

    ResponseHandler.success(res, Messages.COMMON.ROLES_FETCHED, roles);
  });

  /**
   * Fetches all active departments from the departments table.
   * GET /api/v1/common/departments
   */
  public getDepartments = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const departments = await this.commonService.getActiveDepartments();

    ResponseHandler.success(res, Messages.COMMON.DEPARTMENTS_FETCHED, departments);
  });

  /**
   * Fetches all active companies from the companies table.
   * GET /api/v1/common/companies
   */
  public getCompanies = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const companies = await this.commonService.getActiveCompanies();

    ResponseHandler.success(res, Messages.COMMON.COMPANIES_FETCHED, companies);
  });
}
