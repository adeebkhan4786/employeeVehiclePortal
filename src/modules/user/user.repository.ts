import { BaseRepository } from '../../database/base.repository';
import { IUser } from './user.interface';

/**
 * UserRepository handling user queries with inherited SQL injection guards.
 */
export class UserRepository extends BaseRepository {
  private readonly TABLE_NAME = 'users';

  /**
   * Retrieves user by username.
   */
  public async findByUsername(username: string): Promise<IUser | null> {
    return this.findOne<IUser>(this.TABLE_NAME, { username });
  }

  /**
   * Retrieves user by email with role_name from roles table.
   */
  public async findByEmail(email: string): Promise<IUser | null> {
    const sql = `
      SELECT u.*, r.role_name
      FROM \`${this.TABLE_NAME}\` u
      LEFT JOIN \`roles\` r ON u.role_id = r.role_id
      WHERE u.user_email = ? AND u.is_deleted = 0
      LIMIT 1
    `;
    const rows = await this.query<any[]>(sql, [email]);
    return rows.length > 0 ? (rows[0] as IUser) : null;
  }

  /**
   * Retrieves user by numeric ID with role_name from roles table.
   */
  public async findUserById(id: number, includeInactive = false): Promise<IUser | null> {
    const deletedClause = includeInactive ? '' : 'AND u.is_deleted = 0';
    const sql = `
      SELECT u.*, r.role_name
      FROM \`${this.TABLE_NAME}\` u
      LEFT JOIN \`roles\` r ON u.role_id = r.role_id
      WHERE u.user_id = ? ${deletedClause}
      LIMIT 1
    `;
    const rows = await this.query<any[]>(sql, [id]);
    return rows.length > 0 ? (rows[0] as IUser) : null;
  }


  public async createUser(user: IUser): Promise<number> {
    return this.create(this.TABLE_NAME, {
      email: user.user_email,
      password: user.password,
      role: user.role_id || 'user',
    });
  }

  /**
   * Lists active users where role_id != 1, with pagination, department filter, and search.
   */
  public async listUsers(filters: {
    page_number: number;
    count: number;
    department_id?: number;
    search_params?: string;
  }): Promise<{ users: IUser[]; total: number }> {
    const { page_number, count, department_id, search_params } = filters;
    const offset = (page_number - 1) * count;

    const conditions: string[] = ['u.role_id != 1'];
    const params: any[] = [];

    if (department_id) {
      conditions.push('u.department_id = ?');
      params.push(Number(department_id));
    }

    if (search_params) {
      conditions.push('(u.name LIKE ? OR u.email LIKE ?)');
      const searchPattern = `%${search_params}%`;
      params.push(searchPattern, searchPattern);
    }

    const whereClause = conditions.join(' AND ');

    // Count query
    const countSql = `SELECT COUNT(*) as total FROM \`${this.TABLE_NAME}\` u WHERE ${whereClause}`;
    const countResult = await this.query<any[]>(countSql, params);
    const total = countResult[0]?.total || 0;

    // Data query with pagination
    const dataSql = `
      SELECT u.*, r.role_name, d.department_name, c.company_name
      FROM \`${this.TABLE_NAME}\` u
      LEFT JOIN \`roles\` r ON u.role_id = r.id
      LEFT JOIN \`departments\` d ON u.department_id = d.id
      LEFT JOIN \`companies\` c ON u.company_id = c.id
      WHERE ${whereClause}
      ORDER BY u.id DESC
      LIMIT ${Number(count)} OFFSET ${Number(offset)}
    `;
    const users = await this.query<IUser[]>(dataSql, params);

    return { users, total };
  }

  /**
   * Retrieves all active users belonging to a specific department and company.
   */
  public async findUsersByDepartmentAndCompany(
    departmentId: number,
    companyId: number,
    userName?: string,
    user_email?: string
  ): Promise<IUser[]> {
    const conditions: string[] = ['u.department_id = ?', 'u.company_id = ?', 'u.is_active = 1'];
    const params: any[] = [departmentId, companyId];

    if (user_email) {
      conditions.push('u.email != ?');
      params.push(user_email);
    }

    if (userName) {
      conditions.push('(u.name LIKE ? OR u.email LIKE ?)');
      const searchPattern = `%${userName}%`;
      params.push(searchPattern, searchPattern);
    }

    const sql = `
      SELECT u.*, r.role_name, d.department_name, c.company_name
      FROM \`${this.TABLE_NAME}\` u
      LEFT JOIN \`roles\` r ON u.role_id = r.id
      LEFT JOIN \`departments\` d ON d.id = u.department_id
      LEFT JOIN \`companies\` c ON c.id = u.company_id
      WHERE ${conditions.join(' AND ')}
    `;
    return this.query<IUser[]>(sql, params);
  }

  /**
   * Creates a user with full details (used by admin module).
   */
  public async createUserByAdmin(data: {
    name: string;
    email: string;
    password: string;
    mobile: number;
    company_id?: number | null;
    role_id: number;
    department_id?: number | null;
  }): Promise<number> {
    return this.create(this.TABLE_NAME, {
      name: data.name,
      email: data.email,
      password: data.password,
      mobile: data.mobile,
      company_id: data.company_id ?? null,
      role_id: data.role_id,
      department_id: data.department_id ?? null,
    });
  }

  /**
   * Updates OTP for a user by user ID.
   */
  public async updateOtp(userId: number, otp: string): Promise<boolean> {
    return this.update(this.TABLE_NAME, userId, { otp });
  }

  /**
   * Updates user password and clears OTP by user ID.
   */
  public async updatePassword(userId: number, passwordHash: string): Promise<boolean> {
    return this.update(this.TABLE_NAME, userId, { password: passwordHash, otp: null });
  }

  /**
   * Updates user account status (is_active: 1/0), updated_by, and updated_date.
   */
  public async updateAccountStatus(
    userId: number,
    isActive: number,
    updatedBy: number
  ): Promise<boolean> {
    const sql = `
      UPDATE \`${this.TABLE_NAME}\`
      SET \`is_active\` = ?, \`updated_by\` = ?, \`updated_date\` = CURRENT_TIMESTAMP
      WHERE \`id\` = ?
    `;
    const result = await this.query<any>(sql, [isActive, updatedBy, userId]);
    return result.affectedRows > 0;
  }
}
