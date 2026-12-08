import { CommonRepository } from './common.repository';
import { IRole, IDepartment, ICompany } from './common.interface';

/**
 * CommonService encapsulating shared business logic for lookup data (roles, departments, etc.).
 */
export class CommonService {
  private commonRepository: CommonRepository;

  constructor() {
    this.commonRepository = new CommonRepository();
  }

  /**
   * Fetches all active roles from the roles table.
   */
  public async getActiveRoles(): Promise<IRole[]> {
    return this.commonRepository.findAllActiveRoles();
  }

  /**
   * Fetches all active departments from the departments table.
   */
  public async getActiveDepartments(): Promise<IDepartment[]> {
    return this.commonRepository.findAllActiveDepartments();
  }

  /**
   * Fetches all active companies from the companies table.
   */
  public async getActiveCompanies(): Promise<ICompany[]> {
    return this.commonRepository.findAllActiveCompanies();
  }
}
