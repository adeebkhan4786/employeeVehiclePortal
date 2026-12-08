import { BadRequestError, ConflictError } from '../../errors/appError';
import { parseSpreadsheet } from '../../utils/excelParser';
import { logger } from '../../utils/logger';
import { logsService } from '../logs/logs.service';
import { IAddEmployeesResult, IEmployee, ISkippedEmployee } from './admin.interface';
import { AdminRepository } from './admin.repository';
import {
  extractManualEmployeePayloads,
  validateAndNormalizeEmployee,
  validateEmployeeHeaders,
} from './admin.validation';

/**
 * AdminService handling administrative operations including bulk and manual employee onboarding.
 */
export class AdminService {
  private adminRepository: AdminRepository;

  constructor() {
    this.adminRepository = new AdminRepository();
  }

  /**
   * Method 1: Bulk add employees from an uploaded Excel (.xlsx) or CSV sheet.
   */
  public async addEmployeesBulkFromExcel(
    file: Express.Multer.File,
    createdBy: number | null
  ): Promise<IAddEmployeesResult> {
    const { headers, rows } = parseSpreadsheet(file);

    // Ensure all required columns are present in the spreadsheet headers
    validateEmployeeHeaders(headers);

    if (rows.length === 0) {
      throw new BadRequestError('The uploaded Excel sheet contains headers but no employee rows.');
    }

    const validatedRows: Array<{ rowNumber: number; employee: IEmployee }> = [];
    const validationErrors: Array<{ row: number; errors: string[] }> = [];

    for (let i = 0; i < rows.length; i++) {
      const excelRowNumber = i + 2; // 1-based row index accounting for header row at row 1
      const { value, errors } = validateAndNormalizeEmployee(rows[i], createdBy);

      if (errors && errors.length > 0) {
        validationErrors.push({ row: excelRowNumber, errors });
      } else if (value) {
        validatedRows.push({ rowNumber: excelRowNumber, employee: value });
      }
    }

    if (validationErrors.length > 0) {
      const summary = validationErrors
        .slice(0, 10)
        .map((e) => `Row ${e.row}: ${e.errors.join(' ')}`)
        .join(' | ');
      throw new BadRequestError(
        `Validation failed for ${validationErrors.length} row(s) in Excel sheet. ${summary}`
      );
    }

    return this.deduplicateAndInsert(validatedRows, 'bulk', createdBy, false);
  }

  /**
   * Method 2: Manual add employee(s) from a validated JSON payload.
   */
  public async addEmployeesManual(
    body: any,
    createdBy: number | null
  ): Promise<IAddEmployeesResult> {
    const { items, isSingle } = extractManualEmployeePayloads(body);

    const validatedRows: Array<{ rowNumber: number; employee: IEmployee }> = [];
    const validationErrors: Array<{ index: number; errors: string[] }> = [];

    for (let i = 0; i < items.length; i++) {
      const { value, errors } = validateAndNormalizeEmployee(items[i], createdBy);

      if (errors && errors.length > 0) {
        validationErrors.push({ index: i + 1, errors });
      } else if (value) {
        validatedRows.push({ rowNumber: i + 1, employee: value });
      }
    }

    if (validationErrors.length > 0) {
      if (isSingle) {
        throw new BadRequestError(`Validation failed: ${validationErrors[0].errors.join(' ')}`);
      }
      const summary = validationErrors
        .slice(0, 10)
        .map((e) => `Item ${e.index}: ${e.errors.join(' ')}`)
        .join(' | ');
      throw new BadRequestError(
        `Validation failed for ${validationErrors.length} item(s). ${summary}`
      );
    }

    return this.deduplicateAndInsert(validatedRows, 'manual', createdBy, isSingle);
  }

  /**
   * Checks for in-payload duplicates and existing DB employees, then inserts new records.
   */
  private async deduplicateAndInsert(
    validatedRows: Array<{ rowNumber: number; employee: IEmployee }>,
    mode: 'bulk' | 'manual',
    createdBy: number | null,
    isSingleManual: boolean
  ): Promise<IAddEmployeesResult> {
    // 1. Check for duplicates within the payload itself
    const seenCodes = new Set<number>();
    const seenEmails = new Set<string>();
    const payloadDuplicates: string[] = [];

    for (const item of validatedRows) {
      const { employee_code, employee_email } = item.employee;
      if (seenCodes.has(employee_code)) {
        payloadDuplicates.push(
          `${mode === 'bulk' ? 'Row' : 'Item'} ${item.rowNumber}: duplicate employee_code "${employee_code}" in request`
        );
      }
      if (seenEmails.has(employee_email)) {
        payloadDuplicates.push(
          `${mode === 'bulk' ? 'Row' : 'Item'} ${item.rowNumber}: duplicate employee_email "${employee_email}" in request`
        );
      }
      seenCodes.add(employee_code);
      seenEmails.add(employee_email);
    }

    if (payloadDuplicates.length > 0) {
      throw new BadRequestError(
        `Duplicate entries found in upload/payload: ${payloadDuplicates.slice(0, 10).join(' | ')}`
      );
    }

    // 2. Check existing records in database
    const existing = await this.adminRepository.findExistingEmployees(
      Array.from(seenCodes),
      Array.from(seenEmails)
    );

    const existingCodes = new Set(existing.map((e) => Number(e.employee_code)));
    const existingEmails = new Set(existing.map((e) => String(e.employee_email).toLowerCase()));

    const toInsert: IEmployee[] = [];
    const skippedEmployees: ISkippedEmployee[] = [];

    for (const item of validatedRows) {
      const emp = item.employee;
      const codeExists = existingCodes.has(emp.employee_code);
      const emailExists = existingEmails.has(emp.employee_email);

      if (codeExists || emailExists) {
        const reasons: string[] = [];
        if (codeExists) reasons.push(`employee_code ${emp.employee_code} already exists`);
        if (emailExists) reasons.push(`employee_email ${emp.employee_email} already exists`);

        skippedEmployees.push({
          row: item.rowNumber,
          employee_code: emp.employee_code,
          employee_email: emp.employee_email,
          reason: reasons.join(' and '),
        });
      } else {
        toInsert.push(emp);
      }
    }

    if (isSingleManual && skippedEmployees.length > 0) {
      throw new ConflictError(`Employee already exists: ${skippedEmployees[0].reason}.`);
    }

    if (toInsert.length === 0) {
      throw new ConflictError(
        'All provided employees already exist in the database (matching employee_code or employee_email).'
      );
    }

    // 3. Perform transactional batch insert
    const insertedEmployeeIds = await this.adminRepository.insertEmployees(toInsert);

    logger.info(
      `Admin added ${toInsert.length} employee(s) via ${mode} mode (skipped: ${skippedEmployees.length}) by user ID ${createdBy}`
    );

    await logsService.logActivity({
      user_id: createdBy,
      action: mode === 'bulk' ? 'ADD_EMPLOYEES_BULK' : 'ADD_EMPLOYEES_MANUAL',
      module: 'admin',
      api: 'addEmployees',
      description: `Added ${toInsert.length} employee(s) via ${mode} mode (skipped ${skippedEmployees.length}).`,
      employee_id: isSingleManual && insertedEmployeeIds.length === 1 ? insertedEmployeeIds[0] : null,
    });

    return {
      mode,
      totalProcessed: validatedRows.length,
      insertedCount: toInsert.length,
      skippedCount: skippedEmployees.length,
      insertedEmployeeIds,
      skippedEmployees,
    };
  }
}
