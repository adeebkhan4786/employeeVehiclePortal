import  mysql, { type Pool }  from 'mysql2/promise';
import { config } from '../config';
import { logger } from '../utils/logger';

// Initialize connection pooling with optimized sizing limits
export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.name,
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  dateStrings: true, // Returns date outputs as strings instead of auto-casting to JS Dates
});

/**
 * Ensures successful handshake and logs system credentials check.
 */
export const checkDbConnection = async (): Promise<boolean> => {
  try {
    const connection = await pool.getConnection();
    logger.info('Database connection pool established successfully.');
    connection.release();
    return true;
  } catch (error: any) {
    logger.error('CRITICAL: Database connection handshake failed!', {
      error: error.message,
      host: config.db.host,
      database: config.db.name,
    });
    return false;
  }
};
export default pool;
