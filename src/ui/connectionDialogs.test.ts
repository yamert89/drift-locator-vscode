jest.mock(
  'vscode',
  () => ({
    window: {
      showQuickPick: jest.fn(),
      showInputBox: jest.fn(),
    },
  }),
  { virtual: true }
);

import * as vscode from 'vscode';
import { DbConnection, Defaults } from '../core/types';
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
  };

  const mysqlDefaults: Defaults = {
    host: 'localhost',
    port: 3306,
    database: 'mysql',
    schema: null,
    username: 'root',
  };

  it('replaces values that still match previous defaults', () => {
    const result = applyTypeDefaults(
      {
        host: 'localhost',
        port: 5432,
        database: 'postgres',
        schema: 'public',
        username: 'postgres',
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
    savePassword: false,
    isValid: true,
    dbType: 'postgresql',
  };

  const mysql: DbConnection = {
    id: 'mysql',
    name: 'MySQL',
    host: 'localhost',
    port: 3306,
    database: 'mysql',
    schema: null,
    username: 'root',
    savePassword: false,
    isValid: true,
    dbType: 'mysql',
  };

  it('rejects mixed database engines', () => {
    expect(getCrossDatabaseComparisonMessage(postgres, mysql)).toBe(
      'Comparison between PostgreSQL and MySQL is not supported.'
    );
  });

  it('allows same database engines', () => {
    expect(getCrossDatabaseComparisonMessage(postgres, { ...postgres, id: 'pg2' })).toBeUndefined();
  });
});

describe('runAddConnectionWizard', () => {
  const showInputBox = vscode.window.showInputBox as jest.MockedFunction<
    typeof vscode.window.showInputBox
  >;
  const showQuickPick = vscode.window.showQuickPick as jest.MockedFunction<
    typeof vscode.window.showQuickPick
  >;

  const defaultsByType: Record<'postgresql' | 'mysql', Defaults> = {
    postgresql: {
      host: 'localhost',
      port: 5432,
      database: 'postgres',
      schema: 'public',
      username: 'postgres',
    },
    mysql: {
      host: 'localhost',
      port: 3306,
      database: 'mysql',
      schema: null,
      username: 'root',
    },
  };

  beforeEach(() => {
    showInputBox.mockReset();
    showQuickPick.mockReset();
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
      .mockResolvedValueOnce({ label: 'MySQL', dbType: 'mysql' } as any)
      .mockResolvedValueOnce('Yes' as any);

    const result = await runAddConnectionWizard(defaultsByType, 'postgresql');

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
      dbType: 'mysql',
    });
    expect(showInputBox).toHaveBeenCalledTimes(6);
    expect(showInputBox.mock.calls.some(([options]) => options?.prompt === 'Schema')).toBe(false);
  });
});
