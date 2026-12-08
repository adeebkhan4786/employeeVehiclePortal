import { pool } from './connection';
import { logger } from '../utils/logger';

/**
 * Base Repository serving parameterized SQL abstractions to prevent SQL injection.
 * Provides soft delete handling ('is_deleted = 0') by default.
 */
export class BaseRepository {
  /**
   * Executes a parameterized SQL statement.
   * Parameterized queries safely isolate inputs, neutralizing SQL injection vectors.
   */
  protected async query<T>(sql: string, params: any[] = []): Promise<T> {
    try {
      const [rows] = await pool.execute(sql, params);
      return rows as T;
    } catch (error: any) {
      logger.error(`Database operation failed. Query: "${sql}"`, {
        params,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Private helper to build robust WHERE filters from condition dictionaries.
   */
  private buildWhereClause(
    conditions: Record<string, any>,
    includeDeleted: boolean
  ): { clause: string; values: any[] } {
    const keys = Object.keys(conditions);
    const clauses: string[] = [];
    const values: any[] = [];

    for (const key of keys) {
      clauses.push(`\`${key}\` = ?`);
      values.push(conditions[key]);
    }

    if (!includeDeleted) {
      clauses.push('`is_active` = 1');
    }

    const clause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : 'WHERE `is_active` = 1';
    return { clause, values };
  }

  /**
   * Retrieve all matching records in table.
   */
  protected async findAll<T>(
    tableName: string,
    conditions: Record<string, any> = {},
    options: { includeDeleted?: boolean } = {}
  ): Promise<T[]> {
    const includeDeleted = options.includeDeleted ?? false;
    const { clause, values } = this.buildWhereClause(conditions, includeDeleted);

    const sql = `SELECT * FROM \`${tableName}\` ${clause}`;
    return this.query<T[]>(sql, values);
  }

  /**
   * Retrieve a single database record by ID.
   */
  protected async findById<T>(
    tableName: string,
    id: number | string,
    options: { includeDeleted?: boolean } = {}
  ): Promise<T | null> {
    const includeDeleted = options.includeDeleted ?? false;
    const isDeletedClause = includeDeleted ? '' : 'AND `is_active` = 1';

    const sql = `SELECT * FROM \`${tableName}\` WHERE \`id\` = ? ${isDeletedClause} LIMIT 1`;
    const rows = await this.query<any[]>(sql, [id]);
    return rows.length > 0 ? (rows[0] as T) : null;
  }

  /**
   * Retrieve a single record satisfying designated conditions.
   */
  protected async findOne<T>(
    tableName: string,
    conditions: Record<string, any>,
    options: { includeDeleted?: boolean } = {}
  ): Promise<T | null> {
    const includeDeleted = options.includeDeleted ?? false;
    const { clause, values } = this.buildWhereClause(conditions, includeDeleted);

    const sql = `SELECT * FROM \`${tableName}\` ${clause} LIMIT 1`;
    const rows = await this.query<any[]>(sql, values);
    return rows.length > 0 ? (rows[0] as T) : null;
  }

  /**
   * Inserts an object into the designated table.
   * @returns Last inserted primary key id
   */
  protected async create(tableName: string, data: Record<string, any>): Promise<number> {
    const keys = Object.keys(data);
    const columns = keys.map((key) => `\`${key}\``).join(', ');
    const placeholders = keys.map(() => '?').join(', ');
    const values = keys.map((key) => data[key]);

    const sql = `INSERT INTO \`${tableName}\` (${columns}) VALUES (${placeholders})`;
    const result = await this.query<any>(sql, values);
    return result.insertId;
  }

  /**
   * Updates attributes of an object by its primary ID.
   */
  protected async update(
    tableName: string,
    id: number | string,
    data: Record<string, any>
  ): Promise<boolean> {
    const keys = Object.keys(data);
    if (keys.length === 0) return false;

    const setClauses = keys.map((key) => `\`${key}\` = ?`).join(', ');
    const values = keys.map((key) => data[key]);
    values.push(id);

    const sql = `UPDATE \`${tableName}\` SET ${setClauses} WHERE \`id\` = ?`;
    const result = await this.query<any>(sql, values);
    return result.affectedRows > 0;
  }

  /**
   * Performs soft deletion by marking 'is_deleted = 1'.
   */
  protected async softDelete(tableName: string, id: number | string): Promise<boolean> {
    const sql = `UPDATE \`${tableName}\` SET \`is_active\` = 0 WHERE \`id\` = ?`;
    const result = await this.query<any>(sql, [id]);
    return result.affectedRows > 0;
  }
}
