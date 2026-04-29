import { Defaults } from '../core/types';
import { getProvider, registerProvider, supportedDbTypes } from './providerRegistry';

describe('providerRegistry', () => {
  it('returns providers for both database engines', () => {
    const pgDefaults: Defaults = {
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

    registerProvider('postgresql', {
      meta: { getDefaults: () => pgDefaults },
      schemaProvider: { fetchSchema: jest.fn() },
      connectionTester: { testConnection: jest.fn() },
    });
    registerProvider('mysql', {
      meta: { getDefaults: () => mysqlDefaults },
      schemaProvider: { fetchSchema: jest.fn() },
      connectionTester: { testConnection: jest.fn() },
    });

    expect(getProvider('postgresql')?.meta.getDefaults()).toEqual(pgDefaults);
    expect(getProvider('mysql')?.meta.getDefaults()).toEqual(mysqlDefaults);
    expect(supportedDbTypes()).toEqual(expect.arrayContaining(['postgresql', 'mysql']));
  });
});
