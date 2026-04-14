import * as vscode from 'vscode';
import * as path from 'path';
import { ConnectionService } from '../services/connectionService';
import { ConnectionTreeProvider, ConnectionItem } from '../ui/connectionTreeProvider';
import { runAddConnectionWizard, runEditConnectionWizard, runPasswordPrompt } from '../ui/connectionDialogs';
import { getProvider } from '../providers/providerRegistry';
import { PgMeta } from '../db/postgresql/pgMeta';
import { compareSchemas } from '../core/schemaComparator';
import { exportSchemaToFile } from '../core/diffExporter';

export function registerCommands(
    context: vscode.ExtensionContext,
    connectionService: ConnectionService,
    treeProvider: ConnectionTreeProvider,
    treeView: vscode.TreeView<ConnectionItem>
): vscode.Disposable[] {
    const disposables: vscode.Disposable[] = [];
    const meta = new PgMeta();

    disposables.push(
        vscode.commands.registerCommand('driftLocator.addConnection', async () => {
            const existing = connectionService.getAll().map(c => c.name);
            const conn = await runAddConnectionWizard(meta.getDefaults(), connectionService.getLastConnection(), existing);
            if (conn) {
                await connectionService.addConnection(conn);
                connectionService.validateConnection(conn);
            }
        })
    );

    disposables.push(
        vscode.commands.registerCommand('driftLocator.editConnection', async (item: ConnectionItem, selectedItems: ConnectionItem[]) => {
            const target = item ?? selectedItems?.[0];
            if (!target) {
                vscode.window.showErrorMessage('Please select a connection to edit.');
                return;
            }
            const existing = connectionService.getAll().map(c => c.name);
            const updated = await runEditConnectionWizard(target.connection, existing);
            if (updated) {
                try {
                    await connectionService.updateConnection(target.connection.id, updated);
                    connectionService.validateConnection(updated);
                } catch (e: any) {
                    vscode.window.showErrorMessage(e.message);
                }
            }
        })
    );

    disposables.push(
        vscode.commands.registerCommand('driftLocator.deleteConnection', async (item: ConnectionItem, selectedItems: ConnectionItem[]) => {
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
        })
    );

    disposables.push(
        vscode.commands.registerCommand('driftLocator.compareConnections', async (_item: ConnectionItem, selectedItems: ConnectionItem[]) => {
            const selection = (selectedItems && selectedItems.length > 0) ? selectedItems : treeView.selection;
            if (selection.length !== 2) {
                vscode.window.showErrorMessage('Please select exactly 2 connections to compare.');
                return;
            }
            const sourceConn = selection[0].connection;
            const targetConn = selection[1].connection;

            const passwords = await runPasswordPrompt(sourceConn, targetConn);
            if (!passwords) { return; }

            const finalSource = { ...sourceConn, password: passwords.sourcePassword ?? sourceConn.password };
            const finalTarget = { ...targetConn, password: passwords.targetPassword ?? targetConn.password };

            await vscode.window.withProgress({
                location: vscode.ProgressLocation.Window,
                title: 'Comparing schemas...',
            }, async () => {
                try {
                    const sourceProvider = getProvider(finalSource.dbType);
                    const targetProvider = getProvider(finalTarget.dbType);
                    if (!sourceProvider || !targetProvider) {
                        vscode.window.showErrorMessage('Unsupported database type.');
                        return;
                    }
                    const sourceSchema = await sourceProvider.schemaProvider.fetchSchema(finalSource);
                    const targetSchema = await targetProvider.schemaProvider.fetchSchema(finalTarget);
                    compareSchemas(sourceSchema, targetSchema);

                    const workspace = vscode.workspace.workspaceFolders?.[0];
                    if (!workspace) {
                        vscode.window.showErrorMessage('No workspace folder open.');
                        return;
                    }
                    const now = new Date();
                    const timestamp = `${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, '0')}_${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}_${String(now.getMinutes()).padStart(2, '0')}`;
                    const reportDir = path.join(workspace.uri.fsPath, '.driftLocator', timestamp);

                    const sourceFile = path.join(reportDir, `${finalSource.name}.txt`);
                    const targetFile = path.join(reportDir, `${finalTarget.name}.txt`);

                    await exportSchemaToFile(sourceSchema, sourceFile, finalSource.schema);
                    await exportSchemaToFile(targetSchema, targetFile, finalTarget.schema);

                    await vscode.commands.executeCommand('vscode.diff',
                        vscode.Uri.file(sourceFile),
                        vscode.Uri.file(targetFile),
                        `Schema Comparison: ${finalSource.name} vs ${finalTarget.name}`
                    );
                } catch (e: any) {
                    vscode.window.showErrorMessage(`Comparison failed: ${e.message}`);
                }
            });
        })
    );

    disposables.push(
        vscode.commands.registerCommand('driftLocator.refreshConnections', async () => {
            treeProvider.refresh();
        })
    );

    return disposables;
}
