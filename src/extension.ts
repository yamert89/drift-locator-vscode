import * as vscode from 'vscode';
import { SecretService } from './services/secretService';
import { ConnectionService } from './services/connectionService';
import { ConnectionTreeProvider, ConnectionItem } from './ui/connectionTreeProvider';
import { registerCommands } from './commands/commands';
import { registerProvider } from './providers/providerRegistry';
import { PgSchemaProvider } from './db/postgresql/pgSchemaProvider';
import { PgConnectionTester } from './db/postgresql/pgConnectionTester';
import { PgMeta } from './db/postgresql/pgMeta';

export function activate(context: vscode.ExtensionContext): void {
    // Register PostgreSQL provider (extensible point for future DBMS)
    registerProvider('postgresql', {
        schemaProvider: new PgSchemaProvider(),
        connectionTester: new PgConnectionTester(),
        meta: new PgMeta(),
    });

    const secretService = new SecretService(context.secrets);
    const connectionService = new ConnectionService(context, secretService);
    const treeProvider = new ConnectionTreeProvider(connectionService);
    const treeView = vscode.window.createTreeView('driftLocator.connections', {
        treeDataProvider: treeProvider,
        canSelectMany: true,
    });

    const commands = registerCommands(context, connectionService, treeProvider, treeView);
    context.subscriptions.push(treeView, ...commands);
}

export function deactivate(): void {
    // Cleanup if needed
}
