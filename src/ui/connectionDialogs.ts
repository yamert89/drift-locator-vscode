import * as vscode from 'vscode';
import { DatabaseType, DbConnection, Defaults } from '../core/types';

type DefaultsByType = Record<DatabaseType, Defaults>;

interface ConnectionFormValues {
  host: string;
  port: number;
  database: string;
  schema: string | null;
  username: string;
  filePath: string;
}

const DATABASE_TYPE_ITEMS: Array<{ label: string; dbType: DatabaseType }> = [
  { label: 'PostgreSQL', dbType: DatabaseType.PostgreSQL },
  { label: 'MySQL', dbType: DatabaseType.MySQL },
  { label: 'SQLite', dbType: DatabaseType.SQLite },
];

function formatSchemaValue(schema: string | null | undefined): string {
  return schema ?? '';
}

function normalizeSchemaValue(schema: string): string | null {
  const trimmed = schema.trim();
  return trimmed ? trimmed : null;
}

function resolveSchemaValue(
  dbType: DatabaseType,
  database: string,
  schema: string | null
): string | null {
  return dbType === DatabaseType.MySQL ? database : schema;
}

function labelForDatabaseType(dbType: DatabaseType): string {
  return DATABASE_TYPE_ITEMS.find((item) => item.dbType === dbType)?.label ?? dbType;
}

function connectionToFormValues(connection: DbConnection): ConnectionFormValues {
  return {
    host: connection.host,
    port: connection.port,
    database: connection.database,
    schema: connection.schema,
    username: connection.username,
    filePath: connection.filePath,
  };
}

function defaultsToFormValues(defaults: Defaults): ConnectionFormValues {
  return {
    host: defaults.host,
    port: defaults.port,
    database: defaults.database,
    schema: defaults.schema,
    username: defaults.username,
    filePath: defaults.filePath,
  };
}

export function applyTypeDefaults(
  current: ConnectionFormValues,
  previousDefaults: Defaults,
  nextDefaults: Defaults
): ConnectionFormValues {
  const currentSchema = formatSchemaValue(current.schema);
  const previousSchema = formatSchemaValue(previousDefaults.schema);

  return {
    host:
      !current.host.trim() || current.host === previousDefaults.host
        ? nextDefaults.host
        : current.host,
    port: current.port === previousDefaults.port ? nextDefaults.port : current.port,
    database:
      !current.database.trim() || current.database === previousDefaults.database
        ? nextDefaults.database
        : current.database,
    schema:
      !currentSchema.trim() || currentSchema === previousSchema
        ? nextDefaults.schema
        : current.schema,
    username:
      !current.username.trim() || current.username === previousDefaults.username
        ? nextDefaults.username
        : current.username,
    filePath:
      !current.filePath.trim() || current.filePath === previousDefaults.filePath
        ? nextDefaults.filePath
        : current.filePath,
  };
}

async function pickDatabaseType(
  initialType: DatabaseType,
  title: string
): Promise<DatabaseType | undefined> {
  const selected = await vscode.window.showQuickPick(
    DATABASE_TYPE_ITEMS.map((item) => ({
      label: item.label,
      dbType: item.dbType,
      description: item.dbType === initialType ? 'Current default' : undefined,
    })),
    {
      title,
      placeHolder: 'Select a database engine',
      canPickMany: false,
    }
  );

  return selected?.dbType;
}

async function collectConnectionDetails(
  values: ConnectionFormValues,
  dbType: DatabaseType
): Promise<ConnectionFormValues | undefined> {
  if (dbType === DatabaseType.SQLite) {
    const selectedFile = await pickSqliteFile(values.filePath);
    if (selectedFile === undefined) {
      return undefined;
    }

    return {
      host: '',
      port: 0,
      database: '',
      schema: null,
      username: '',
      filePath: selectedFile,
    };
  }

  const host = await vscode.window.showInputBox({
    prompt: 'Host',
    value: values.host,
    validateInput: (value) => (value.trim() ? undefined : 'Host is required'),
  });
  if (host === undefined) {
    return undefined;
  }

  const portStr = await vscode.window.showInputBox({
    prompt: 'Port',
    value: String(values.port),
    validateInput: (value) => {
      if (!value.trim()) {
        return 'Port is required';
      }
      const n = parseInt(value, 10);
      if (isNaN(n)) {
        return 'Port must be a number';
      }
      return undefined;
    },
  });
  if (portStr === undefined) {
    return undefined;
  }

  const database = await vscode.window.showInputBox({
    prompt: 'Database',
    value: values.database,
    validateInput: (value) => (value.trim() ? undefined : 'Database is required'),
  });
  if (database === undefined) {
    return undefined;
  }

  let schema: string | null;
  if (dbType === DatabaseType.MySQL) {
    schema = database.trim();
  } else {
    const schemaInput = await vscode.window.showInputBox({
      prompt: 'Schema',
      value: formatSchemaValue(values.schema),
      validateInput: () => undefined,
    });
    if (schemaInput === undefined) {
      return undefined;
    }
    schema = normalizeSchemaValue(schemaInput);
  }

  const username = await vscode.window.showInputBox({
    prompt: 'Username',
    value: values.username,
    validateInput: (value) => (value.trim() ? undefined : 'Username is required'),
  });
  if (username === undefined) {
    return undefined;
  }

  return {
    host: host.trim(),
    port: parseInt(portStr.trim(), 10),
    database: database.trim(),
    schema: resolveSchemaValue(dbType, database.trim(), schema),
    username: username.trim(),
    filePath: '',
  };
}

async function pickSqliteFile(currentFilePath: string): Promise<string | undefined> {
  const defaultUri = currentFilePath.trim() ? vscode.Uri.file(currentFilePath.trim()) : undefined;
  const selected = await vscode.window.showOpenDialog({
    title: 'Select SQLite Database',
    openLabel: 'Select',
    canSelectMany: false,
    canSelectFiles: true,
    canSelectFolders: false,
    filters: {
      'SQLite Database Files': ['db'],
    },
    defaultUri,
  });

  return selected?.[0]?.fsPath;
}

export async function runAddConnectionWizard(
  defaultsByType: DefaultsByType,
  initialDbType: DatabaseType,
  lastConnection?: DbConnection,
  existingNames?: string[]
): Promise<DbConnection | undefined> {
  const name = await vscode.window.showInputBox({
    prompt: 'Connection Name',
    validateInput: (value) => {
      if (!value.trim()) {
        return 'Connection name is required';
      }
      if (existingNames?.includes(value.trim())) {
        return 'Connection name already exists';
      }
      return undefined;
    },
  });
  if (name === undefined) {
    return undefined;
  }

  const dbType = await pickDatabaseType(initialDbType, 'Database Engine');
  if (dbType === undefined) {
    return undefined;
  }

  const initialValues = lastConnection
    ? applyTypeDefaults(
        connectionToFormValues(lastConnection),
        defaultsByType[lastConnection.dbType],
        defaultsByType[dbType]
      )
    : defaultsToFormValues(defaultsByType[dbType]);

  const details = await collectConnectionDetails(initialValues, dbType);
  if (!details) {
    return undefined;
  }

  if (dbType === DatabaseType.SQLite) {
    return {
      id: name.trim(),
      name: name.trim(),
      ...details,
      savePassword: false,
      isValid: true,
      dbType,
    };
  }

  const password = await vscode.window.showInputBox({
    prompt: 'Password',
    password: true,
  });
  if (password === undefined) {
    return undefined;
  }

  const savePasswordPick = await vscode.window.showQuickPick(['Yes', 'No'], {
    placeHolder: 'Save password?',
    canPickMany: false,
  });
  if (savePasswordPick === undefined) {
    return undefined;
  }

  return {
    id: name.trim(),
    name: name.trim(),
    ...details,
    password: password.trim(),
    savePassword: savePasswordPick === 'Yes',
    isValid: true,
    dbType,
  };
}

export async function runEditConnectionWizard(
  connection: DbConnection,
  defaultsByType: DefaultsByType,
  existingNames?: string[]
): Promise<DbConnection | undefined> {
  const name = await vscode.window.showInputBox({
    prompt: 'Connection Name',
    value: connection.name,
    validateInput: (value) => {
      if (!value.trim()) {
        return 'Connection name is required';
      }
      const others = existingNames?.filter((n) => n !== connection.name) ?? [];
      if (others.includes(value.trim())) {
        return 'Connection name already exists';
      }
      return undefined;
    },
  });
  if (name === undefined) {
    return undefined;
  }

  const dbType = await pickDatabaseType(connection.dbType, 'Database Engine');
  if (dbType === undefined) {
    return undefined;
  }

  const initialValues = applyTypeDefaults(
    connectionToFormValues(connection),
    defaultsByType[connection.dbType],
    defaultsByType[dbType]
  );
  const details = await collectConnectionDetails(initialValues, dbType);
  if (!details) {
    return undefined;
  }

  if (dbType === DatabaseType.SQLite) {
    return {
      id: name.trim(),
      name: name.trim(),
      ...details,
      savePassword: false,
      isValid: connection.isValid,
      dbType,
    };
  }

  const password = await vscode.window.showInputBox({
    prompt: 'Password',
    value: connection.password ?? '',
    password: true,
  });
  if (password === undefined) {
    return undefined;
  }

  const savePasswordPick = await vscode.window.showQuickPick(['Yes', 'No'], {
    placeHolder: 'Save password?',
    canPickMany: false,
  });
  if (savePasswordPick === undefined) {
    return undefined;
  }

  return {
    id: name.trim(),
    name: name.trim(),
    ...details,
    password: password.trim(),
    savePassword: savePasswordPick === 'Yes',
    isValid: connection.isValid,
    dbType,
  };
}

async function promptConnectionPassword(
  connection: DbConnection
): Promise<{ password?: string; cancelled: boolean }> {
  if (connection.dbType === DatabaseType.SQLite) {
    return { cancelled: false };
  }

  let password: string | undefined = connection.savePassword ? connection.password : undefined;

  if (connection.savePassword && password === undefined) {
    const pwd = await vscode.window.showInputBox({
      prompt: `${connection.name} password (saved password missing)`,
      password: true,
    });
    if (pwd === undefined) {
      return { cancelled: true };
    }
    password = pwd.trim() || undefined;
  } else if (!connection.savePassword) {
    const pwd = await vscode.window.showInputBox({
      prompt: `${connection.name} password`,
      password: true,
    });
    if (pwd === undefined) {
      return { cancelled: true };
    }
    password = pwd.trim() || undefined;
  }

  return { password, cancelled: false };
}

export function getCrossDatabaseComparisonMessage(
  source: DbConnection,
  target: DbConnection
): string | undefined {
  if (source.dbType === target.dbType) {
    return undefined;
  }

  return `Comparison between ${labelForDatabaseType(source.dbType)} and ${labelForDatabaseType(target.dbType)} is not supported.`;
}

export async function runPasswordPrompt(
  source: DbConnection,
  target: DbConnection
): Promise<{ sourcePassword?: string; targetPassword?: string } | undefined> {
  const sourceResult = await promptConnectionPassword(source);
  if (sourceResult.cancelled) {
    return undefined;
  }

  const targetResult = await promptConnectionPassword(target);
  if (targetResult.cancelled) {
    return undefined;
  }

  return {
    sourcePassword: sourceResult.password,
    targetPassword: targetResult.password,
  };
}
