jest.mock(
  'vscode',
  () => ({
    window: {
      showQuickPick: jest.fn(),
      showInputBox: jest.fn(),
      showOpenDialog: jest.fn(),
    },
    Uri: {
      file: jest.fn((value: string) => ({ fsPath: value })),
    },
  }),
  { virtual: true }
);

import * as vscode from 'vscode';
import { DatabaseType, DbConnection, Defaults } from '../core/types';
import {
  applyTypeDefaults,
  getCrossDatabaseComparisonMessage,
  runAddConnectionWizard,
} from './connectionDialogs';

describe('applyTypeDefaults', () => {
  const postgresDefaults: Defaults = {
    host: 'localhost',
    port: 5432,
    database: 'postgres',
    schema: 'public',
    username: 'postgres',
    filePath: '',
  };

  const mysqlDefaults: Defaults = {
    host: 'localhost',
    port: 3306,
    database: 'mysql',
    schema: null,
    username: 'root',
    filePath: '',
  };

  const sqliteDefaults: Defaults = {
    host: '',
    port: 0,
    database: '',
    schema: null,
    username: '',
    filePath: '/tmp/default.db',
  };

  it('replaces values that still match previous defaults', () => {
    const result = applyTypeDefaults(
      {
        host: 'localhost',
        port: 5432,
        database: 'postgres',
        schema: 'public',
        username: 'postgres',
        filePath: '',
      },
      postgresDefaults,
      mysqlDefaults
    );

    expect(result).toEqual({
      host: 'localhost',
      port: 3306,
      database: 'mysql',
      schema: null,
      username: 'root',
      filePath: '',
    });
  });

  it('keeps user-edited values', () => {
    const result = applyTypeDefaults(
      {
        host: 'db.internal',
        port: 5432,
        database: 'custom_db',
        schema: 'analytics',
        username: 'app_user',
        filePath: '/tmp/custom.db',
      },
      postgresDefaults,
      mysqlDefaults
    );

    expect(result).toEqual({
      host: 'db.internal',
      port: 3306,
      database: 'custom_db',
      schema: 'analytics',
      username: 'app_user',
      filePath: '/tmp/custom.db',
    });
  });

  it('replaces sqlite file path when the old default is still in use', () => {
    const result = applyTypeDefaults(
      {
        host: '',
        port: 0,
        database: '',
        schema: null,
        username: '',
        filePath: '/tmp/default.db',
      },
      sqliteDefaults,
      postgresDefaults
    );

    expect(result).toEqual({
      host: 'localhost',
      port: 5432,
      database: 'postgres',
      schema: 'public',
      username: 'postgres',
      filePath: '',
    });
  });
});

describe('getCrossDatabaseComparisonMessage', () => {
  const postgres: DbConnection = {
    id: 'pg',
    name: 'PG',
    host: 'localhost',
    port: 5432,
    database: 'postgres',
    schema: 'public',
    username: 'postgres',
    filePath: '',
    savePassword: false,
    isValid: true,
    dbType: DatabaseType.PostgreSQL,
  };

  const mysql: DbConnection = {
    id: 'mysql',
    name: 'MySQL',
    host: 'localhost',
    port: 3306,
    database: 'mysql',
    schema: null,
    username: 'root',
    filePath: '',
    savePassword: false,
    isValid: true,
    dbType: DatabaseType.MySQL,
  };

  const sqlite: DbConnection = {
    id: 'sqlite',
    name: 'SQLite',
    host: '',
    port: 0,
    database: '',
    schema: null,
    username: '',
    filePath: '/tmp/local.db',
    savePassword: false,
    isValid: true,
    dbType: DatabaseType.SQLite,
  };

  it('rejects mixed database engines', () => {
    expect(getCrossDatabaseComparisonMessage(postgres, mysql)).toBe(
      'Comparison between PostgreSQL and MySQL is not supported.'
    );
  });

  it('allows same database engines', () => {
    expect(getCrossDatabaseComparisonMessage(postgres, { ...postgres, id: 'pg2' })).toBeUndefined();
  });

  it('rejects PostgreSQL and SQLite comparisons', () => {
    expect(getCrossDatabaseComparisonMessage(postgres, sqlite)).toBe(
      'Comparison between PostgreSQL and SQLite is not supported.'
    );
  });
});

describe('runAddConnectionWizard', () => {
  const showInputBox = vscode.window.showInputBox as jest.MockedFunction<
    typeof vscode.window.showInputBox
  >;
  const showQuickPick = vscode.window.showQuickPick as jest.MockedFunction<
    typeof vscode.window.showQuickPick
  >;
  const showOpenDialog = vscode.window.showOpenDialog as jest.MockedFunction<
    typeof vscode.window.showOpenDialog
  >;

  const defaultsByType: Record<DatabaseType, Defaults> = {
    [DatabaseType.PostgreSQL]: {
      host: 'localhost',
      port: 5432,
      database: 'postgres',
      schema: 'public',
      username: 'postgres',
      filePath: '',
    },
    [DatabaseType.MySQL]: {
      host: 'localhost',
      port: 3306,
      database: 'mysql',
      schema: null,
      username: 'root',
      filePath: '',
    },
    [DatabaseType.SQLite]: {
      host: '',
      port: 0,
      database: '',
      schema: null,
      username: '',
      filePath: '',
    },
  };

  beforeEach(() => {
    showInputBox.mockReset();
    showQuickPick.mockReset();
    showOpenDialog.mockReset();
  });

  it('does not prompt for schema when adding a MySQL connection', async () => {
    showInputBox
      .mockResolvedValueOnce('MySQL Local')
      .mockResolvedValueOnce('127.0.0.1')
      .mockResolvedValueOnce('3306')
      .mockResolvedValueOnce('appdb')
      .mockResolvedValueOnce('root')
      .mockResolvedValueOnce('secret');
    showQuickPick
      .mockResolvedValueOnce({ label: 'MySQL', dbType: DatabaseType.MySQL } as any)
      .mockResolvedValueOnce('Yes' as any);

    const result = await runAddConnectionWizard(defaultsByType, DatabaseType.PostgreSQL);

    expect(result).toMatchObject({
      id: 'MySQL Local',
      name: 'MySQL Local',
      host: '127.0.0.1',
      port: 3306,
      database: 'appdb',
      schema: 'appdb',
      username: 'root',
      password: 'secret',
      savePassword: true,
      dbType: DatabaseType.MySQL,
    });
    expect(showInputBox).toHaveBeenCalledTimes(6);
    expect(showInputBox.mock.calls.some(([options]) => options?.prompt === 'Schema')).toBe(false);
  });

  it('uses a file picker for sqlite connections and skips password prompts', async () => {
    showInputBox.mockResolvedValueOnce('SQLite Local');
    showQuickPick.mockResolvedValueOnce({ label: 'SQLite', dbType: DatabaseType.SQLite } as any);
    showOpenDialog.mockResolvedValueOnce([{ fsPath: '/tmp/app.db' } as any]);

    const result = await runAddConnectionWizard(defaultsByType, DatabaseType.PostgreSQL);

    expect(result).toMatchObject({
      id: 'SQLite Local',
      name: 'SQLite Local',
      host: '',
      port: 0,
      database: '',
      schema: null,
      username: '',
      filePath: '/tmp/app.db',
      savePassword: false,
      dbType: DatabaseType.SQLite,
    });
    expect(result?.password).toBeUndefined();
    expect(showInputBox).toHaveBeenCalledTimes(1);
    expect(showOpenDialog).toHaveBeenCalledTimes(1);
    expect(showOpenDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: {
          'SQLite Database Files': ['db'],
        },
      })
    );
  });
});
