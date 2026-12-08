import app from './app';
import { config } from './config';
import { checkDbConnection } from './database/connection';
import { logger } from './utils/logger';

/**
 * Boots the server by checking database connection pool integrity first.
 */
const startServer = async (): Promise<void> => {
  // 1. Ensure MySQL database is fully accessible on bootstrap
  const isDbReady = await checkDbConnection();
  if (!isDbReady) {
    logger.error('CRITICAL: Server startup aborted because database is unreachable.');
    process.exit(1);
  }

  // 2. Open HTTP network ports
  const server = app.listen(config.port, () => {
    logger.info(`=================================================`);
    logger.info(`  employee_vehicle_portal Server started in [${config.env}] mode`);
    logger.info(`  Access Address: http://localhost:${config.port}`);
    logger.info(`  Health Endpoint: http://localhost:${config.port}/health`);
    logger.info(`=================================================`);
  });

  // 3. Graceful Termination of connection pipelines on systems crash
  const terminateGracefully = (error: Error, crashType: string): void => {
    logger.error(`CRITICAL FAILURE: ${crashType} caught! Inactive server teardown started.`, {
      message: error.message,
      stack: error.stack,
    });

    server.close(() => {
      logger.info('Express server connections closed. Inactive process shutdown complete.');
      process.exit(1);
    });

    // Enforce hard-kill timer if keep-alives delay termination
    setTimeout(() => {
      logger.error('System teardown timed out. Force-terminating server process.');
      process.exit(1);
    }, 10000);
  };

  // Bind unhandled event intercepts to log anomalies before shut-offs
  process.on('unhandledRejection', (reason: any) => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    terminateGracefully(error, 'Unhandled Promise Rejection');
  });

  process.on('uncaughtException', (error: Error) => {
    terminateGracefully(error, 'Uncaught Exception');
  });
};

startServer();
