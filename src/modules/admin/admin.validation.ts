import Joi from 'joi';
import { BadRequestError } from '../../errors/appError';
import { excelSerialToTimestamp } from '../../utils/excelParser';
import { sanitizeData } from '../../utils/sanitizer';
import { IEmployee } from './admin.interface';

export const REQUIRED_EMPLOYEE_HEADERS = [
  'employee_code',
  'employee_name',
  'employee_email',
  'designation',
  'department',
  'company_code',
  'company_name',
] as const;

/**
 * Formats a Date instance as a MySQL UTC timestamp ('YYYY-MM-DD HH:mm:ss').
 */
function formatDateToMysqlTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate()
  )} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

/**
 * Normalizes joining_date from ISO, MySQL timestamp, DD/MM/YYYY, or Excel serial number.
 */
function normalizeJoiningDate(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;

    // Support DD/MM/YYYY or DD-MM-YYYY (with optional HH:mm:ss)
    const dmyMatch = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      trimmed
    );
    if (dmyMatch) {
      const day = Number(dmyMatch[1]);
      const month = Number(dmyMatch[2]);
      const year = Number(dmyMatch[3]);
      const hour = dmyMatch[4] ? Number(dmyMatch[4]) : 0;
      const minute = dmyMatch[5] ? Number(dmyMatch[5]) : 0;
      const second = dmyMatch[6] ? Number(dmyMatch[6]) : 0;

      const parsed = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
      if (
        hour > 23 ||
        minute > 59 ||
        second > 59 ||
        parsed.getUTCHours() !== hour ||
        parsed.getUTCMinutes() !== minute ||
        parsed.getUTCSeconds() !== second ||
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() !== month - 1 ||
        parsed.getUTCDate() !== day
      ) {
        throw new Error('joining_date is not a valid calendar date.');
      }
      return formatDateToMysqlTimestamp(parsed);
    }

    // Numeric string (e.g., Excel serial date stored as string)
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      return excelSerialToTimestamp(Number(trimmed));
    }

    // Standard YYYY-MM-DD
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const parsed = new Date(`${trimmed}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error('joining_date must be a valid date or timestamp.');
      }
      return `${trimmed} 00:00:00`;
    }

    // Naive YYYY-MM-DD HH:mm:ss or YYYY-MM-DDTHH:mm:ss (without timezone offset)
    const naiveDateTimeMatch = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?$/.exec(
      trimmed
    );
    if (naiveDateTimeMatch) {
      const parsed = new Date(`${naiveDateTimeMatch[1]}T${naiveDateTimeMatch[2]}Z`);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error('joining_date must be a valid date or timestamp.');
      }
      return `${naiveDateTimeMatch[1]} ${naiveDateTimeMatch[2]}`;
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error('joining_date must be a valid date or timestamp.');
    }
    return formatDateToMysqlTimestamp(parsed);
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return excelSerialToTimestamp(value);
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatDateToMysqlTimestamp(value);
  }

  throw new Error('joining_date must be a valid date or timestamp.');
}

/**
 * Coerces raw input (from JSON or Excel row) before Joi validation.
 */
function preprocessEmployeeInput(raw: Record<string, any>): Record<string, any> {
  const cleaned = sanitizeData(raw || {});

  const toNullable = (val: any) =>
    val === undefined || val === null || (typeof val === 'string' && val.trim() === '')
      ? null
      : val;

  const normalizeMobile = (val: any) => {
    const nullable = toNullable(val);
    if (nullable === null) return null;
    if (typeof nullable === 'string') {
      const trimmed = nullable.trim();
      if (/^\+?[\d\s]+$/.test(trimmed)) {
        return trimmed.replace(/[\s+]/g, '');
      }
      return trimmed;
    }
    return nullable;
  };

  const normalizeStatus = (val: any) => {
    if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
      return 0;
    }
    if (typeof val === 'boolean') return val ? 1 : 0;
    if (typeof val === 'string') {
      const lower = val.trim().toLowerCase();
      if (lower === 'true') return 1;
      if (lower === 'false') return 0;
    }
    return val;
  };

  return {
    employee_code:
      typeof cleaned.employee_code === 'string'
        ? cleaned.employee_code.trim()
        : cleaned.employee_code,
    employee_name:
      cleaned.employee_name !== undefined && cleaned.employee_name !== null
        ? String(cleaned.employee_name).trim()
        : cleaned.employee_name,
    employee_email:
      cleaned.employee_email !== undefined && cleaned.employee_email !== null
        ? String(cleaned.employee_email).trim().toLowerCase()
        : cleaned.employee_email,
    designation:
      cleaned.designation !== undefined && cleaned.designation !== null
        ? String(cleaned.designation).trim()
        : cleaned.designation,
    department:
      cleaned.department !== undefined && cleaned.department !== null
        ? String(cleaned.department).trim()
        : cleaned.department,
    company_code:
      cleaned.company_code !== undefined && cleaned.company_code !== null
        ? String(cleaned.company_code).trim()
        : cleaned.company_code,
    company_name:
      cleaned.company_name !== undefined && cleaned.company_name !== null
        ? String(cleaned.company_name).trim()
        : cleaned.company_name,
    mobile_no: normalizeMobile(cleaned.mobile_no),
    role_id:
      cleaned.role_id === undefined ||
      cleaned.role_id === null ||
      (typeof cleaned.role_id === 'string' && cleaned.role_id.trim() === '')
        ? 5
        : cleaned.role_id,
    employee_status: normalizeStatus(cleaned.employee_status),
    joining_date: cleaned.joining_date,
  };
}

/**
 * Joi schema enforcing employees table column types and length limits.
 */
export const employeeSchema = Joi.object({
  employee_code: Joi.number().integer().positive().required().messages({
    'any.required': 'employee_code is required.',
    'number.base': 'employee_code must be a valid integer.',
    'number.integer': 'employee_code must be an integer.',
    'number.positive': 'employee_code must be a positive integer.',
  }),
  employee_name: Joi.string().trim().min(1).max(45).required().messages({
    'any.required': 'employee_name is required.',
    'string.empty': 'employee_name cannot be empty.',
    'string.max': 'employee_name must not exceed 45 characters.',
  }),
  employee_email: Joi.string().trim().lowercase().email().max(45).required().messages({
    'any.required': 'employee_email is required.',
    'string.empty': 'employee_email cannot be empty.',
    'string.email': 'employee_email must be a valid email address.',
    'string.max': 'employee_email must not exceed 45 characters.',
  }),
  designation: Joi.string().trim().min(1).max(45).required().messages({
    'any.required': 'designation is required.',
    'string.empty': 'designation cannot be empty.',
    'string.max': 'designation must not exceed 45 characters.',
  }),
  department: Joi.string().trim().min(1).max(45).required().messages({
    'any.required': 'department is required.',
    'string.empty': 'department cannot be empty.',
    'string.max': 'department must not exceed 45 characters.',
  }),
  company_code: Joi.string().trim().min(1).max(45).required().messages({
    'any.required': 'company_code is required.',
    'string.empty': 'company_code cannot be empty.',
    'string.max': 'company_code must not exceed 45 characters.',
  }),
  company_name: Joi.string().trim().min(1).max(200).required().messages({
    'any.required': 'company_name is required.',
    'string.empty': 'company_name cannot be empty.',
    'string.max': 'company_name must not exceed 200 characters.',
  }),
  mobile_no: Joi.number()
    .integer()
    .min(1000000)
    .max(999999999999999)
    .allow(null)
    .default(null)
    .messages({
      'number.base': 'mobile_no must be a valid numeric phone number.',
      'number.integer': 'mobile_no must be an integer.',
      'number.min': 'mobile_no must be at least 7 digits.',
      'number.max': 'mobile_no must not exceed 15 digits.',
    }),
  role_id: Joi.number().integer().positive().default(5).messages({
    'number.base': 'role_id must be a valid integer.',
    'number.integer': 'role_id must be an integer.',
    'number.positive': 'role_id must be a positive integer.',
  }),
  employee_status: Joi.number().integer().valid(0, 1).default(0).messages({
    'number.base': 'employee_status must be 0 or 1.',
    'any.only': 'employee_status must be 0 or 1.',
  }),
  joining_date: Joi.any().optional().allow(null, ''),
});

/**
 * Validates that an Excel/CSV sheet contains all required employee column headers.
 */
export function validateEmployeeHeaders(headers: string[]): void {
  const headerSet = new Set(headers);
  const missing = REQUIRED_EMPLOYEE_HEADERS.filter((h) => !headerSet.has(h));
  if (missing.length > 0) {
    throw new BadRequestError(
      `Missing required column header(s) in Excel sheet: ${missing.join(', ')}`
    );
  }
}

/**
 * Validates and normalizes a single employee record (JSON object or Excel row).
 */
export function validateAndNormalizeEmployee(
  raw: Record<string, any>,
  createdBy: number | null
): { value?: IEmployee; errors?: string[] } {
  const preprocessed = preprocessEmployeeInput(raw);

  const { error, value } = employeeSchema.validate(preprocessed, {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
  });

  const errors: string[] = [];
  if (error) {
    for (const detail of error.details) {
      errors.push(detail.message);
    }
  }

  let normalizedJoiningDate: string | null = null;
  try {
    normalizedJoiningDate = normalizeJoiningDate(preprocessed.joining_date);
  } catch (dateErr: any) {
    errors.push(dateErr.message);
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    value: {
      employee_code: Number(value.employee_code),
      employee_name: value.employee_name,
      employee_email: value.employee_email,
      designation: value.designation,
      department: value.department,
      company_code: value.company_code,
      company_name: value.company_name,
      mobile_no: value.mobile_no !== null && value.mobile_no !== undefined ? Number(value.mobile_no) : null,
      role_id: Number(value.role_id ?? 5),
      employee_status: Number(value.employee_status ?? 0),
      joining_date: normalizedJoiningDate,
      created_by: createdBy,
    },
  };
}

/**
 * Extracts and validates the manual JSON payload (single object, array, or { employees: [...] }).
 */
export function extractManualEmployeePayloads(body: any): {
  items: Record<string, any>[];
  isSingle: boolean;
} {
  if (!body || (typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length === 0)) {
    throw new BadRequestError(
      'Request body is empty. Upload an Excel (.xlsx/.csv) file or provide employee JSON data.'
    );
  }

  if (Array.isArray(body)) {
    if (body.length === 0) {
      throw new BadRequestError('Employee list cannot be empty.');
    }
    return { items: body, isSingle: false };
  }

  if (typeof body === 'object' && Array.isArray(body.employees)) {
    if (body.employees.length === 0) {
      throw new BadRequestError('Employees array cannot be empty.');
    }
    return { items: body.employees, isSingle: false };
  }

  if (typeof body === 'object') {
    return { items: [body], isSingle: true };
  }

  throw new BadRequestError('Invalid JSON payload for adding employees.');
}
