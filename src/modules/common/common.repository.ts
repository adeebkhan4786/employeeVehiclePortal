import { BaseRepository } from '../../database/base.repository';
import { IRole, IDepartment, ICompany } from './common.interface';

/**
 * CommonRepository handling shared lookup queries (roles, departments, etc.)
 * with inherited SQL injection guards from BaseRepository.
 */
export class CommonRepository extends BaseRepository {
  private readonly ROLES_TABLE = 'roles';
  private readonly DEPARTMENTS_TABLE = 'departments';
  private readonly COMPANIES_TABLE = 'companies';

  /**
   * Retrieves all active (non-deleted) roles from the roles table.
   */
  public async findAllActiveRoles(): Promise<IRole[]> {
    return this.findAll<IRole>(this.ROLES_TABLE, { is_active: 1 });
  }

  /**
   * Retrieves all active (non-deleted) departments from the departments table.
   */
  public async findAllActiveDepartments(): Promise<IDepartment[]> {
    return this.findAll<IDepartment>(this.DEPARTMENTS_TABLE, { is_active: 1 });
  }

  /**
   * Retrieves all active (non-deleted) companies from the companies table.
   */
  public async findAllActiveCompanies(): Promise<ICompany[]> {
    return this.findAll<ICompany>(this.COMPANIES_TABLE, { is_active: 1 });
  }
}
