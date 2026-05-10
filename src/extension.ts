import * as vscode from 'vscode';
import { SecretService } from './services/secretService';
import { ConnectionService } from './services/connectionService';
import { ConnectionTreeProvider } from './ui/connectionTreeProvider';
import { registerCommands } from './commands/commands';
import { registerProvider } from './providers/providerRegistry';
import { PgSchemaProvider } from './db/postgresql/pgSchemaProvider';
import { PgConnectionTester } from './db/postgresql/pgConnectionTester';
import { PgMeta } from './db/postgresql/pgMeta';
import { MysqlSchemaProvider } from './db/mysql/mysqlSchemaProvider';
import { MysqlConnectionTester } from './db/mysql/mysqlConnectionTester';
import { MysqlMeta } from './db/mysql/mysqlMeta';
import { SqliteSchemaProvider } from './db/sqlite/sqliteSchemaProvider';
import { SqliteConnectionTester } from './db/sqlite/sqliteConnectionTester';
import { SqliteMeta } from './db/sqlite/sqliteMeta';
import { DatabaseType } from './core/types';
import { logError } from './services/logger';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  try {
    registerProvider(DatabaseType.PostgreSQL, {
      schemaProvider: new PgSchemaProvider(),
      connectionTester: new PgConnectionTester(),
      meta: new PgMeta(),
    });
    registerProvider(DatabaseType.MySQL, {
      schemaProvider: new MysqlSchemaProvider(),
      connectionTester: new MysqlConnectionTester(),
      meta: new MysqlMeta(),
    });
    registerProvider(DatabaseType.SQLite, {
      schemaProvider: new SqliteSchemaProvider(),
      connectionTester: new SqliteConnectionTester(),
      meta: new SqliteMeta(),
    });

    const secretService = new SecretService(context.secrets);
    const connectionService = new ConnectionService(context, secretService);
    await connectionService.initialize();
    const treeProvider = new ConnectionTreeProvider(connectionService);
    const treeView = vscode.window.createTreeView('driftLocator.connections', {
      treeDataProvider: treeProvider,
      canSelectMany: true,
    });

    const commands = registerCommands(context, connectionService, treeView);
    context.subscriptions.push(treeView, ...commands);
  } catch (error) {
    logError('Extension activation failed', error);
    throw error;
  }
}

export function deactivate(): void {
  // Cleanup if needed
}
