import { BaseRepository } from '../../database/base.repository';
import { IActivityLog } from './logs.interface';

/**
 * Logs database operations handler, inheriting parameterized query methods to secure insertions.
 */
export class LogsRepository extends BaseRepository {
  /**
   * Stores a general user action activity record.
   */
  public async logActivity(log: IActivityLog): Promise<number> {
    return this.create('activity_logs', {
      user_id: log.user_id ?? null,
      action: log.action,
      module: log.module,
      api: log.api,
      description: log.description,
      employee_id: log.employee_id ?? null,
    });
  }

}