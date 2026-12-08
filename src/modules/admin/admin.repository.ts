import { BaseRepository } from '../../database/base.repository';
import { pool } from '../../database/connection';
import { IEmployee } from './admin.interface';

/**
 * AdminRepository handling database operations for the admin module.
 */
export class AdminRepository extends BaseRepository {
  private readonly EMPLOYEES_TABLE = 'employees';

  /**
   * Finds existing employees matching any of the given employee_codes or employee_emails.
   */
  public async findExistingEmployees(
    codes: number[],
    emails: string[]
  ): Promise<Array<{ employee_code: number; employee_email: string }>> {
    if (codes.length === 0 && emails.length === 0) {
      return [];
    }

    const chunkSize = 1000;
    const results: Array<{ employee_code: number; employee_email: string }> = [];
    const maxLen = Math.max(codes.length, emails.length);

    for (let i = 0; i < maxLen; i += chunkSize) {
      const codeChunk = codes.slice(i, i + chunkSize);
      const emailChunk = emails.slice(i, i + chunkSize);

      const clauses: string[] = [];
      const params: any[] = [];

      if (codeChunk.length > 0) {
        const codePlaceholders = codeChunk.map(() => '?').join(', ');
        clauses.push(`\`employee_code\` IN (${codePlaceholders})`);
        params.push(...codeChunk);
      }

      if (emailChunk.length > 0) {
        const emailPlaceholders = emailChunk.map(() => '?').join(', ');
        clauses.push(`LOWER(\`employee_email\`) IN (${emailPlaceholders})`);
        params.push(...emailChunk.map((e) => e.toLowerCase()));
      }

      const sql = `
        SELECT \`employee_code\`, \`employee_email\`
        FROM \`${this.EMPLOYEES_TABLE}\`
        WHERE ${clauses.join(' OR ')}
      `;

      const chunkRows = await this.query<Array<{ employee_code: number; employee_email: string }>>(
        sql,
        params
      );
      results.push(...chunkRows);
    }

    return results;
  }

  /**
   * Inserts one or more employees into the employees table inside a transaction.
   * Batches inserts to stay well within MySQL prepared-statement placeholder limits.
   */
  public async insertEmployees(employees: IEmployee[]): Promise<number[]> {
    if (employees.length === 0) {
      return [];
    }

    const columns = [
      'employee_code',
      'employee_name',
      'employee_email',
      'designation',
      'department',
      'company_code',
      'company_name',
      'mobile_no',
      'role_id',
      'employee_status',
      'joining_date',
      'created_by',
    ];

    const columnSql = columns.map((col) => `\`${col}\``).join(', ');
    const rowPlaceholder = `(${columns.map(() => '?').join(', ')})`;
    const chunkSize = 500;
    const insertedIds: number[] = [];

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      for (let i = 0; i < employees.length; i += chunkSize) {
        const chunk = employees.slice(i, i + chunkSize);
        const placeholders = chunk.map(() => rowPlaceholder).join(', ');
        const values: any[] = [];

        for (const emp of chunk) {
          values.push(
            emp.employee_code,
            emp.employee_name,
            emp.employee_email,
            emp.designation,
            emp.department,
            emp.company_code,
            emp.company_name,
            emp.mobile_no,
            emp.role_id,
            emp.employee_status,
            emp.joining_date,
            emp.created_by
          );
        }

        const sql = `INSERT INTO \`${this.EMPLOYEES_TABLE}\` (${columnSql}) VALUES ${placeholders}`;
        const [result]: any = await connection.execute(sql, values);

        const firstId = Number(result.insertId || 0);
        const affectedRows = Number(result.affectedRows || chunk.length);
        for (let k = 0; k < affectedRows; k++) {
          if (firstId > 0) {
            insertedIds.push(firstId + k);
          }
        }
      }

      await connection.commit();
      return insertedIds;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}
