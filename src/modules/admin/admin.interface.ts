export interface IEmployee {
  employee_id?: number;
  employee_code: number;
  employee_name: string;
  employee_email: string;
  designation: string;
  department: string;
  company_code: string;
  company_name: string;
  mobile_no: number | null;
  role_id: number;
  employee_status: number;
  joining_date: string | null;
  created_by: number | null;
}

export interface ISkippedEmployee {
  row?: number;
  employee_code: number;
  employee_email: string;
  reason: string;
}

export interface IAddEmployeesResult {
  mode: 'bulk' | 'manual';
  totalProcessed: number;
  insertedCount: number;
  skippedCount: number;
  insertedEmployeeIds: number[];
  skippedEmployees: ISkippedEmployee[];
}
