export interface IActivityLog {
  id?: number;
  user_id: number | null;
  action: string;
  module: string;
  api: string;
  description: string;
  created_date?: string;
  employee_id?: number | null;
}

