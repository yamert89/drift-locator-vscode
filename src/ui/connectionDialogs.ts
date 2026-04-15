import * as vscode from 'vscode';
import { DbConnection, Defaults } from '../core/types';

export async function runAddConnectionWizard(
    defaults: Defaults,
    lastConnection?: DbConnection,
    existingNames?: string[]
): Promise<DbConnection | undefined> {
    const name = await vscode.window.showInputBox({
        prompt: 'Connection Name',
        validateInput: (value) => {
            if (!value.trim()) { return 'Connection name is required'; }
            if (existingNames?.includes(value.trim())) { return 'Connection name already exists'; }
            return undefined;
        },
    });
    if (name === undefined) { return undefined; }

    const host = await vscode.window.showInputBox({
        prompt: 'Host',
        value: lastConnection?.host ?? defaults.host,
        validateInput: (value) => value.trim() ? undefined : 'Host is required',
    });
    if (host === undefined) { return undefined; }

    const portStr = await vscode.window.showInputBox({
        prompt: 'Port',
        value: String(lastConnection?.port ?? defaults.port),
        validateInput: (value) => {
            if (!value.trim()) { return 'Port is required'; }
            const n = parseInt(value, 10);
            if (isNaN(n)) { return 'Port must be a number'; }
            return undefined;
        },
    });
    if (portStr === undefined) { return undefined; }

    const database = await vscode.window.showInputBox({
        prompt: 'Database',
        value: lastConnection?.database ?? defaults.database,
        validateInput: (value) => value.trim() ? undefined : 'Database is required',
    });
    if (database === undefined) { return undefined; }

    const schema = await vscode.window.showInputBox({
        prompt: 'Schema',
        value: lastConnection?.schema ?? defaults.schema,
        validateInput: (value) => value.trim() ? undefined : 'Schema is required',
    });
    if (schema === undefined) { return undefined; }

    const username = await vscode.window.showInputBox({
        prompt: 'Username',
        value: lastConnection?.username ?? defaults.username,
        validateInput: (value) => value.trim() ? undefined : 'Username is required',
    });
    if (username === undefined) { return undefined; }

    const password = await vscode.window.showInputBox({
        prompt: 'Password (optional)',
        password: true,
    });
    if (password === undefined) { return undefined; }

    const savePasswordPick = await vscode.window.showQuickPick(['Yes', 'No'], {
        placeHolder: 'Save password?',
        canPickMany: false,
    });
    if (savePasswordPick === undefined) { return undefined; }

    return {
        id: name.trim(),
        name: name.trim(),
        host: host.trim(),
        port: parseInt(portStr.trim(), 10),
        database: database.trim(),
        schema: schema.trim(),
        username: username.trim(),
        password: password.trim(),
        savePassword: savePasswordPick === 'Yes',
        isValid: true,
        dbType: 'postgresql',
    };
}

export async function runEditConnectionWizard(
    connection: DbConnection,
    existingNames?: string[]
): Promise<DbConnection | undefined> {
    const name = await vscode.window.showInputBox({
        prompt: 'Connection Name',
        value: connection.name,
        validateInput: (value) => {
            if (!value.trim()) { return 'Connection name is required'; }
            const others = existingNames?.filter(n => n !== connection.name) ?? [];
            if (others.includes(value.trim())) { return 'Connection name already exists'; }
            return undefined;
        },
    });
    if (name === undefined) { return undefined; }

    const host = await vscode.window.showInputBox({
        prompt: 'Host',
        value: connection.host,
        validateInput: (value) => value.trim() ? undefined : 'Host is required',
    });
    if (host === undefined) { return undefined; }

    const portStr = await vscode.window.showInputBox({
        prompt: 'Port',
        value: String(connection.port),
        validateInput: (value) => {
            if (!value.trim()) { return 'Port is required'; }
            const n = parseInt(value, 10);
            if (isNaN(n)) { return 'Port must be a number'; }
            return undefined;
        },
    });
    if (portStr === undefined) { return undefined; }

    const database = await vscode.window.showInputBox({
        prompt: 'Database',
        value: connection.database,
        validateInput: (value) => value.trim() ? undefined : 'Database is required',
    });
    if (database === undefined) { return undefined; }

    const schema = await vscode.window.showInputBox({
        prompt: 'Schema',
        value: connection.schema,
        validateInput: (value) => value.trim() ? undefined : 'Schema is required',
    });
    if (schema === undefined) { return undefined; }

    const username = await vscode.window.showInputBox({
        prompt: 'Username',
        value: connection.username,
        validateInput: (value) => value.trim() ? undefined : 'Username is required',
    });
    if (username === undefined) { return undefined; }

    const password = await vscode.window.showInputBox({
        prompt: 'Password (optional)',
        value: connection.password ?? '',
        password: true,
    });
    if (password === undefined) { return undefined; }

    const savePasswordPick = await vscode.window.showQuickPick(['Yes', 'No'], {
        placeHolder: 'Save password?',
        canPickMany: false,
    });
    if (savePasswordPick === undefined) { return undefined; }

    return {
        id: name.trim(),
        name: name.trim(),
        host: host.trim(),
        port: parseInt(portStr.trim(), 10),
        database: database.trim(),
        schema: schema.trim(),
        username: username.trim(),
        password: password.trim(),
        savePassword: savePasswordPick === 'Yes',
        isValid: connection.isValid,
        dbType: connection.dbType,
    };
}

async function promptConnectionPassword(
    connection: DbConnection
): Promise<{ password?: string; cancelled: boolean }> {
    let password: string | undefined = connection.savePassword
        ? connection.password
        : undefined;

    if (connection.savePassword && password === undefined) {
        const pwd = await vscode.window.showInputBox({
            prompt: `${connection.name} password (saved password missing)`,
            password: true,
        });
        if (pwd === undefined) { return { cancelled: true }; }
        password = pwd.trim() || undefined;
    } else if (!connection.savePassword) {
        const pwd = await vscode.window.showInputBox({
            prompt: `${connection.name} password`,
            password: true,
        });
        if (pwd === undefined) { return { cancelled: true }; }
        password = pwd.trim() || undefined;
    }

    return { password, cancelled: false };
}

export async function runPasswordPrompt(
    source: DbConnection,
    target: DbConnection
): Promise<{ sourcePassword?: string; targetPassword?: string } | undefined> {
    const sourceResult = await promptConnectionPassword(source);
    if (sourceResult.cancelled) { return undefined; }

    const targetResult = await promptConnectionPassword(target);
    if (targetResult.cancelled) { return undefined; }

    return {
        sourcePassword: sourceResult.password,
        targetPassword: targetResult.password,
    };
}
