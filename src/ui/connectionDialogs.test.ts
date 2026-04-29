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

import { DbConnection, Defaults } from '../core/types';
import { applyTypeDefaults, getCrossDatabaseComparisonMessage } from './connectionDialogs';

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
