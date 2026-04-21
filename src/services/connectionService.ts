import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { DbConnection } from '../core/types';
import { SecretService } from './secretService';
import { getProvider } from '../providers/providerRegistry';

export class ConnectionService {
    private readonly connections = new Map<string, DbConnection>();
    private lastConnection: DbConnection | undefined;
    private readonly changeEmitter = new vscode.EventEmitter<void>();
    public readonly onConnectionsChanged = this.changeEmitter.event;

    constructor(
        private readonly context: vscode.ExtensionContext,
        private readonly secretService: SecretService
    ) {
        this.loadConnections();
        this.loadLastConnection();
    }

    getAll(): DbConnection[] {
        return Array.from(this.connections.values()).sort((a, b) => a.name.localeCompare(b.name));
    }

    getById(id: string): DbConnection | undefined {
        return this.connections.get(id);
    }

    async addConnection(connection: DbConnection): Promise<void> {
        this.connections.set(connection.id, connection);
        this.lastConnection = connection;
        await this.savePasswordAsync(connection);
        await this.saveConnections();
        await this.saveLastConnection();
        this.changeEmitter.fire();
    }

    async updateConnectionValidationStatus(id: string, isValid: boolean): Promise<void> {
        const conn = this.connections.get(id);
        if (conn && conn.isValid !== isValid) {
            const updated: DbConnection = { ...conn, isValid };
            this.connections.set(id, updated);
            await this.saveConnections();
            this.changeEmitter.fire();
        }
    }

    async removeConnection(id: string): Promise<void> {
        if (this.connections.has(id)) {
            this.connections.delete(id);
            await this.secretService.removePassword(id);
            await this.saveConnections();
            this.changeEmitter.fire();
        }
    }

    async updateConnection(oldId: string, newConnection: DbConnection): Promise<void> {
        if (oldId !== newConnection.id && this.connections.has(newConnection.id)) {
            throw new Error(`Connection with name '${newConnection.name}' already exists`);
        }
        if (oldId !== newConnection.id) {
            this.connections.delete(oldId);
            await this.secretService.removePassword(oldId);
        }
        this.connections.set(newConnection.id, newConnection);
        await this.savePasswordAsync(newConnection);
        if (this.lastConnection?.id === oldId) {
            this.lastConnection = newConnection;
            await this.saveLastConnection();
        }
        await this.saveConnections();
        this.changeEmitter.fire();
    }

    getLastConnection(): DbConnection | undefined {
        return this.lastConnection;
    }

    async validateConnection(connection: DbConnection): Promise<void> {
        const provider = getProvider(connection.dbType);
        if (!provider) {
            await this.updateConnectionValidationStatus(connection.id, false);
            vscode.window.showErrorMessage(`Unknown database type: ${connection.dbType}`);
            return;
        }
        try {
            const ok = await provider.connectionTester.testConnection(connection);
            await this.updateConnectionValidationStatus(connection.id, ok);
            if (ok) {
                vscode.window.showInformationMessage(`Connection '${connection.name}' validated successfully`);
            } else {
                vscode.window.showErrorMessage(`Connection '${connection.name}' failed to connect`);
            }
        } catch (e) {
            await this.updateConnectionValidationStatus(connection.id, false);
            vscode.window.showErrorMessage(`Connection '${connection.name}' validation error: ${e}`);
        }
    }

    private getStorageDirPath(): string {
        const workspace = vscode.workspace.workspaceFolders?.[0];
        if (workspace) {
            return path.join(workspace.uri.fsPath, '.driftLocator', 'system');
        }
        return path.join(this.context.globalStorageUri.fsPath, '.driftLocator', 'system');
    }

    private async ensureStorageDir(): Promise<string> {
        const dir = this.getStorageDirPath();
        await fs.promises.mkdir(dir, { recursive: true });
        return dir;
    }

    private getConnectionsFile(): string {
        return path.join(this.getStorageDirPath(), 'connections.json');
    }

    private getLastConnectionFile(): string {
        return path.join(this.getStorageDirPath(), 'last-connection.json');
    }

    private async saveConnections(): Promise<void> {
        const file = path.join(await this.ensureStorageDir(), 'connections.json');
        const list = this.getAll().map(c => this.stripPassword(c));
        await fs.promises.writeFile(file, JSON.stringify(list, null, 2), 'utf-8');
    }

    private async saveLastConnection(): Promise<void> {
        if (this.lastConnection) {
            const file = path.join(await this.ensureStorageDir(), 'last-connection.json');
            await fs.promises.writeFile(file, JSON.stringify(this.stripPassword(this.lastConnection), null, 2), 'utf-8');
        } else {
            const file = this.getLastConnectionFile();
            await fs.promises.rm(file).catch(() => { /* ignore */ });
        }
    }

    private stripPassword(conn: DbConnection): DbConnection {
        return { ...conn, password: undefined };
    }

    private async savePasswordAsync(connection: DbConnection): Promise<void> {
        if (connection.savePassword) {
            await this.secretService.savePassword(connection.id, connection.password);
        } else {
            await this.secretService.removePassword(connection.id);
        }
    }

    private async loadConnections(): Promise<void> {
        const file = this.getConnectionsFile();
        try {
            const data = await fs.promises.readFile(file, 'utf-8');
            const list: DbConnection[] = JSON.parse(data);
            this.connections.clear();
            for (const conn of list) {
                if (conn.savePassword) {
                    try {
                        const pwd = await this.secretService.getPassword(conn.id);
                        this.connections.set(conn.id, { ...conn, password: pwd });
                    } catch {
                        // password not found, keep without password
                        this.connections.set(conn.id, conn);
                    }
                } else {
                    this.connections.set(conn.id, conn);
                }
            }
        } catch {
            // ignore read/parse errors
        }
    }

    private async loadLastConnection(): Promise<void> {
        const file = this.getLastConnectionFile();
        try {
            const data = await fs.promises.readFile(file, 'utf-8');
            const conn: DbConnection = JSON.parse(data);
            if (conn.savePassword) {
                try {
                    const pwd = await this.secretService.getPassword(conn.id);
                    this.lastConnection = { ...conn, password: pwd };
                } catch {
                    // password not found, keep without password
                    this.lastConnection = conn;
                }
            } else {
                this.lastConnection = conn;
            }
        } catch {
            // ignore
        }
    }
}
