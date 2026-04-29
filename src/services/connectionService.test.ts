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
      savePassword: false,
      isValid: true,
    });

    expect(connection).toBeDefined();
    expect(connection?.dbType).toBe('postgresql');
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
      savePassword: false,
      isValid: true,
      dbType: 'mysql',
    });

    expect(connection).toEqual({
      id: 'mysql-local',
      name: 'mysql-local',
      host: 'localhost',
      port: 3306,
      database: 'mysql',
      schema: null,
      username: 'root',
      savePassword: false,
      isValid: true,
      dbType: 'mysql',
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
      dbType: 'sqlite',
    });

    expect(connection).toBeUndefined();
  });
});
