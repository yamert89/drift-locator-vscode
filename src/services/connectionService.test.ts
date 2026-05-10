jest.mock(
  'vscode',
  () => ({
    EventEmitter: class {
      public event = jest.fn();
      fire(): void {}
    },
    window: {
      showWarningMessage: jest.fn(),
      showErrorMessage: jest.fn(),
      showInformationMessage: jest.fn(),
    },
  }),
  { virtual: true }
);

import { DatabaseType } from '../core/types';
import { normalizeStoredConnection } from './connectionService';

describe('normalizeStoredConnection', () => {
  it('defaults missing dbType to postgresql', () => {
    const connection = normalizeStoredConnection({
      id: 'local',
      name: 'local',
      host: 'localhost',
      port: 5432,
      database: 'postgres',
      schema: 'public',
      username: 'postgres',
      filePath: '',
      savePassword: false,
      isValid: true,
    });

    expect(connection).toBeDefined();
    expect(connection?.dbType).toBe(DatabaseType.PostgreSQL);
    expect(connection?.schema).toBe('public');
  });

  it('keeps mysql connections intact', () => {
    const connection = normalizeStoredConnection({
      id: 'mysql-local',
      name: 'mysql-local',
      host: 'localhost',
      port: 3306,
      database: 'mysql',
      schema: null,
      username: 'root',
      filePath: '',
      savePassword: false,
      isValid: true,
      dbType: DatabaseType.MySQL,
    });

    expect(connection).toEqual({
      id: 'mysql-local',
      name: 'mysql-local',
      host: 'localhost',
      port: 3306,
      database: 'mysql',
      schema: null,
      username: 'root',
      filePath: '',
      savePassword: false,
      isValid: true,
      dbType: DatabaseType.MySQL,
    });
  });

  it('normalizes sqlite connections with file paths', () => {
    const connection = normalizeStoredConnection({
      id: 'sqlite-local',
      name: 'sqlite-local',
      filePath: '/tmp/local.db',
      savePassword: false,
      isValid: true,
      dbType: DatabaseType.SQLite,
    });

    expect(connection).toEqual({
      id: 'sqlite-local',
      name: 'sqlite-local',
      host: '',
      port: 0,
      database: '',
      schema: null,
      username: '',
      filePath: '/tmp/local.db',
      password: undefined,
      savePassword: false,
      isValid: true,
      dbType: DatabaseType.SQLite,
    });
  });

  it('rejects unknown database engines', () => {
    const connection = normalizeStoredConnection({
      id: 'unknown',
      name: 'unknown',
      host: 'localhost',
      port: 1,
      database: 'db',
      schema: null,
      username: 'user',
      savePassword: false,
      isValid: false,
      filePath: '',
      dbType: 'oracle',
    });

    expect(connection).toBeUndefined();
  });
});
