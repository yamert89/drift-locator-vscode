import * as vscode from 'vscode';
import * as path from 'path';
import { ConnectionService } from '../services/connectionService';
import { ConnectionItem } from '../ui/connectionTreeProvider';
import {
  getCrossDatabaseComparisonMessage,
  runAddConnectionWizard,
  runEditConnectionWizard,
  runPasswordPrompt,
} from '../ui/connectionDialogs';
import { DatabaseType, Defaults } from '../core/types';
import { getProvider, supportedDbTypes } from '../providers/providerRegistry';
import { compareSchemas } from '../core/schemaComparator';
import { exportSchemaToFile } from '../core/diffExporter';
import { logError, sanitizeConnection, showLogs } from '../services/logger';

function getConnectionScope(connection: {
  dbType: DatabaseType;
  schema: string | null;
  filePath: string;
}): string | undefined {
  if (connection.dbType === DatabaseType.SQLite) {
    return connection.filePath || undefined;
  }

  return connection.schema ?? undefined;
}

function getConnectionEndpoint(connection: {
  dbType: DatabaseType;
  host: string;
  port: number;
  database: string;
  filePath: string;
}): string {
  if (connection.dbType === DatabaseType.SQLite) {
    return connection.filePath;
  }

  return `${connection.host}:${connection.port}/${connection.database}`;
}

function getDefaultsByType(): Record<DatabaseType, Defaults> {
  const defaults = {} as Record<DatabaseType, Defaults>;

  for (const dbType of supportedDbTypes()) {
    const provider = getProvider(dbType);
    if (provider) {
      defaults[dbType] = provider.meta.getDefaults();
    }
  }

  return defaults;
}

export function registerCommands(
  context: vscode.ExtensionContext,
  connectionService: ConnectionService,
  treeView: vscode.TreeView<ConnectionItem>
): vscode.Disposable[] {
  const disposables: vscode.Disposable[] = [];

  disposables.push(
    vscode.commands.registerCommand('driftLocator.addConnection', async () => {
      const existing = connectionService.getAll().map((c) => c.name);
      const defaultsByType = getDefaultsByType();
      const initialDbType =
        connectionService.getLastConnection()?.dbType ?? DatabaseType.PostgreSQL;
      const conn = await runAddConnectionWizard(
        defaultsByType,
        initialDbType,
        connectionService.getLastConnection(),
        existing
      );
      if (conn) {
        await connectionService.addConnection(conn);
        void connectionService.validateConnection(conn);
      }
    })
  );

  disposables.push(
    vscode.commands.registerCommand(
      'driftLocator.editConnection',
      async (item: ConnectionItem, selectedItems: ConnectionItem[]) => {
        const target = item ?? selectedItems?.[0];
        if (!target) {
          vscode.window.showErrorMessage('Please select a connection to edit.');
          return;
        }
        const existing = connectionService.getAll().map((c) => c.name);
        const updated = await runEditConnectionWizard(
          target.connection,
          getDefaultsByType(),
          existing
        );
        if (updated) {
          try {
            await connectionService.updateConnection(target.connection.id, updated);
            void connectionService.validateConnection(updated);
          } catch (e: any) {
            logError('Failed to update connection', e, {
              oldConnectionId: target.connection.id,
              updatedConnection: sanitizeConnection(updated),
            });
            showLogs();
            vscode.window.showErrorMessage(e.message);
          }
        }
      }
    )
  );

  disposables.push(
    vscode.commands.registerCommand(
      'driftLocator.deleteConnection',
      async (item: ConnectionItem, selectedItems: ConnectionItem[]) => {
        const target = item ?? selectedItems?.[0];
        if (!target) {
          vscode.window.showErrorMessage('Please select a connection to delete.');
          return;
        }
        const answer = await vscode.window.showWarningMessage(
          `Are you sure you want to delete connection '${target.connection.name}'?`,
          'Yes',
          'No'
        );
        if (answer === 'Yes') {
          await connectionService.removeConnection(target.connection.id);
        }
      }
    )
  );

  disposables.push(
    vscode.commands.registerCommand(
      'driftLocator.compareConnections',
      async (_item: ConnectionItem, selectedItems: ConnectionItem[]) => {
        const selection =
          selectedItems && selectedItems.length > 0 ? selectedItems : treeView.selection;
        if (selection.length !== 2) {
          vscode.window.showErrorMessage('Please select exactly 2 connections to compare.');
          return;
        }
        const sourceConn = selection[0].connection;
        const targetConn = selection[1].connection;
        const crossDbMessage = getCrossDatabaseComparisonMessage(sourceConn, targetConn);
        if (crossDbMessage) {
          vscode.window.showErrorMessage(crossDbMessage);
          return;
        }

        const passwords = await runPasswordPrompt(sourceConn, targetConn);
        if (!passwords) {
          return;
        }

        const finalSource = {
          ...sourceConn,
          password: passwords.sourcePassword ?? sourceConn.password,
        };
        const finalTarget = {
          ...targetConn,
          password: passwords.targetPassword ?? targetConn.password,
        };

        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Window,
            title: 'Comparing schemas...',
          },
          async () => {
            try {
              const sourceProvider = getProvider(finalSource.dbType);
              const targetProvider = getProvider(finalTarget.dbType);
              if (!sourceProvider || !targetProvider) {
                logError('Unsupported database engine during compare', undefined, {
                  sourceDbType: finalSource.dbType,
                  targetDbType: finalTarget.dbType,
                });
                vscode.window.showErrorMessage('Unsupported database engine.');
                return;
              }
              const sourceSchema = await sourceProvider.schemaProvider.fetchSchema(finalSource);
              const targetSchema = await targetProvider.schemaProvider.fetchSchema(finalTarget);
              compareSchemas(sourceSchema, targetSchema);

              const workspace = vscode.workspace.workspaceFolders?.[0];
              if (!workspace) {
                logError('Compare failed because no workspace folder is open');
                vscode.window.showErrorMessage('No workspace folder open.');
                return;
              }
              const now = new Date();
              const timestamp = `${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, '0')}_${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}_${String(now.getMinutes()).padStart(2, '0')}`;
              const reportDir = path.join(workspace.uri.fsPath, '.driftLocator', timestamp);

              const sourceFile = path.join(reportDir, `${finalSource.name}.txt`);
              const targetFile = path.join(reportDir, `${finalTarget.name}.txt`);

              await exportSchemaToFile(sourceSchema, sourceFile, {
                connectionName: finalSource.name,
                endpoint: getConnectionEndpoint(finalSource),
                scope: getConnectionScope(finalSource),
              });
              await exportSchemaToFile(targetSchema, targetFile, {
                connectionName: finalTarget.name,
                endpoint: getConnectionEndpoint(finalTarget),
                scope: getConnectionScope(finalTarget),
              });

              await vscode.commands.executeCommand(
                'vscode.diff',
                vscode.Uri.file(sourceFile),
                vscode.Uri.file(targetFile),
                `Schema Comparison: ${finalSource.name} vs ${finalTarget.name}`
              );
            } catch (e: any) {
              logError('Comparison failed', e, {
                source: sanitizeConnection(finalSource),
                target: sanitizeConnection(finalTarget),
              });
              showLogs();
              vscode.window.showErrorMessage(`Comparison failed: ${e.message}`);
            }
          }
        );
      }
    )
  );

  return disposables;
}
