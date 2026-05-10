import * as fs from 'fs';
import * as path from 'path';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import { DbConnection } from '../../core/types';
import { ConnectionTester } from '../../providers/connectionTester';
import { logError, sanitizeConnection } from '../../services/logger';

export function normalizeSqliteFilePath(filePath: string): string {
  if (!filePath.trim()) {
    throw new Error('SQLite database file path must not be empty');
  }

  const normalizedPath = path.resolve(filePath.trim());
  const stats = fs.statSync(normalizedPath, { throwIfNoEntry: false });
  if (!stats) {
    throw new Error(`SQLite database file does not exist: ${normalizedPath}`);
  }
  if (!stats.isFile()) {
    throw new Error(`SQLite database path must point to a file: ${normalizedPath}`);
  }
  fs.accessSync(normalizedPath, fs.constants.R_OK);

  return normalizedPath;
}

export async function openSqliteDatabase(filePath: string): Promise<Database> {
  const normalizedPath = normalizeSqliteFilePath(filePath);
  return open({
    filename: normalizedPath,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
}

export class SqliteConnectionTester implements ConnectionTester {
  async testConnection(connection: DbConnection): Promise<boolean> {
    let database: Database | undefined;

    try {
      database = await openSqliteDatabase(connection.filePath);
      await database.get('SELECT 1');
      return true;
    } catch (error) {
      logError('SQLite connection test failed', error, {
        connection: sanitizeConnection(connection),
      });
      return false;
    } finally {
      await database?.close().catch(() => {
        /* ignore */
      });
    }
  }
}
