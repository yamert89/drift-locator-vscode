import { Client } from 'pg';
import { ConnectionTester } from '../../providers/connectionTester';
import { DbConnection } from '../../core/types';
import { logError, sanitizeConnection } from '../../services/logger';

export class PgConnectionTester implements ConnectionTester {
  async testConnection(connection: DbConnection): Promise<boolean> {
    const client = new Client({
      host: connection.host,
      port: connection.port,
      database: connection.database,
      user: connection.username,
      password: connection.password ?? '',
      connectionTimeoutMillis: 5000,
    });

    try {
      await client.connect();
      await client.query('SELECT 1');
      return await this.schemaExists(client, connection.schema);
    } catch (error) {
      logError('PostgreSQL connection test failed', error, {
        connection: sanitizeConnection(connection),
      });
      return false;
    } finally {
      await client.end().catch(() => {
        /* ignore */
      });
    }
  }

  private async schemaExists(client: Client, schema: string | null): Promise<boolean> {
    if (schema === null) {
      return true;
    }

    const result = await client.query(
      'SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = $1) AS exists',
      [schema]
    );
    return result.rows[0]?.exists === true;
  }
}
