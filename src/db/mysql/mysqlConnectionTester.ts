import mysql from 'mysql2/promise';
import { DbConnection } from '../../core/types';
import { ConnectionTester } from '../../providers/connectionTester';
import { logError, sanitizeConnection } from '../../services/logger';

export class MysqlConnectionTester implements ConnectionTester {
  async testConnection(connection: DbConnection): Promise<boolean> {
    let client: mysql.Connection | undefined;

    try {
      client = await mysql.createConnection({
        host: connection.host,
        port: connection.port,
        database: connection.database,
        user: connection.username,
        password: connection.password ?? '',
        connectTimeout: 5000,
      });
      await client.query('SELECT 1');
      return true;
    } catch (error) {
      logError('MySQL connection test failed', error, {
        connection: sanitizeConnection(connection),
      });
      return false;
    } finally {
      await client?.end().catch(() => {
        /* ignore */
      });
    }
  }
}
