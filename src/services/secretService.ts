import * as vscode from 'vscode';

const PREFIX = 'drift-locator.connection.';

export class SecretService {
    constructor(private readonly secrets: vscode.SecretStorage) {}

    async savePassword(connectionId: string, password: string | undefined): Promise<void> {
        const key = PREFIX + connectionId;
        if (password !== undefined) {
            await this.secrets.store(key, password);
        } else {
            await this.secrets.delete(key);
        }
    }

    async getPassword(connectionId: string): Promise<string | undefined> {
        const key = PREFIX + connectionId;
        return await this.secrets.get(key) ?? undefined;
    }

    async removePassword(connectionId: string): Promise<void> {
        const key = PREFIX + connectionId;
        await this.secrets.delete(key);
    }
}
