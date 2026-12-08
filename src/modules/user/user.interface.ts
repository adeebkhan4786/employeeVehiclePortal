export interface IUser {
  user_id?: number;
  employee_code: number;
  user_name?: string;
  user_email?: string;
  password?: string;
  mobile_no?: number;
  designation?: string;
  department?: string;
  company_code?: string;
  company_name?: string;
  role_id?: string | number;
  role_name?: string;
  is_deleted?: number;
  created_on?: string;
  created_by?: number;
}
