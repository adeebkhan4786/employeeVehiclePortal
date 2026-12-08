import { LogsRepository } from './logs.repository';
import { IActivityLog } from './logs.interface';
import { logger } from '../../utils/logger';

/**
 * System logs service capturing activity and workflow approvals.
 * Handled as a singleton, mirroring events both in Winston streams and MySQL.
 */
export class LogsService {
  private logsRepository: LogsRepository;

  constructor() {
    this.logsRepository = new LogsRepository();
  }

  /**
   * Records a user session action into database and prints key details to logger.
   */
  public async logActivity(log: IActivityLog): Promise<void> {
    try {
      await this.logsRepository.logActivity(log);
      logger.info(`[Activity] User ID ${log.user_id || 'System'} | Action: ${log.action} | Module: ${log.module} | Details: ${log.description}`);
    } catch (error: any) {
      // Non-blocking catch to ensure logging bugs don't throw critical client errors
      logger.error('Database activity logging failed!', {
        error: error.message,
        payload: log,
      });
    }
  }

}

// Export singleton instance for system-wide access
export const logsService = new LogsService();
export default logsService;
