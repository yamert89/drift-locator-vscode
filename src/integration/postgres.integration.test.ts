import { Client } from 'pg';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import { DatabaseType, DbConnection } from '../core/types';
import { PgConnectionTester } from '../db/postgresql/pgConnectionTester';
import { PgSchemaProvider } from '../db/postgresql/pgSchemaProvider';
import * as logger from '../services/logger';

jest.setTimeout(180000);

describe('PostgreSQL integration', () => {
  const postgresVersion = process.env.POSTGRES_VERSION || '15';
  let container: StartedTestContainer;
  let setupClient: Client;
  let connection: DbConnection;
  let runtimeUnavailableMessage: string | undefined;

  function makeConnection(overrides: Partial<DbConnection> = {}): DbConnection {
    return {
      ...connection,
      ...overrides,
    };
  }

  async function connectWithRetry(
    config: ConstructorParameters<typeof Client>[0]
  ): Promise<Client> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= 15; attempt += 1) {
      const client = new Client(config);
      try {
        await client.connect();
        await client.query('SELECT 1');
        return client;
      } catch (error) {
        lastError = error;
        await client.end().catch(() => {
          /* ignore */
        });
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to connect to PostgreSQL container after retries');
  }

  beforeAll(async () => {
    try {
      container = await new GenericContainer(`postgres:${postgresVersion}`)
        .withEnvironment({
          POSTGRES_DB: 'testdb',
          POSTGRES_USER: 'test',
          POSTGRES_PASSWORD: 'test',
        })
        .withExposedPorts(5432)
        .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/i))
        .start();

      connection = {
        id: 'postgres-test',
        name: 'postgres-test',
        host: container.getHost(),
        port: container.getMappedPort(5432),
        database: 'testdb',
        schema: 'app_schema',
        username: 'test',
        filePath: '',
        password: 'test',
        savePassword: false,
        isValid: true,
        dbType: DatabaseType.PostgreSQL,
      };

      setupClient = await connectWithRetry({
        host: connection.host,
        port: connection.port,
        database: connection.database,
        user: connection.username,
        password: connection.password,
        connectionTimeoutMillis: 5000,
      });
      await setupClient.query('CREATE SCHEMA app_schema');
      await setupClient.query('CREATE TABLE app_schema.audit_log (action text)');
      await setupClient.query(`
        CREATE OR REPLACE PROCEDURE app_schema.log_action(IN action_text VARCHAR)
        LANGUAGE SQL
        AS $$
          INSERT INTO app_schema.audit_log(action) VALUES (action_text);
        $$;
      `);
    } catch (error) {
      runtimeUnavailableMessage = error instanceof Error ? error.message : String(error);
    }
  });

  afterAll(async () => {
    await setupClient?.end().catch(() => {
      /* ignore */
    });
    await container?.stop().catch(() => {
      /* ignore */
    });
  });

  it('validates existing, missing, and unscoped schemas', async () => {
    if (runtimeUnavailableMessage) {
      console.warn(`Skipping PostgreSQL integration test: ${runtimeUnavailableMessage}`);
      return;
    }

    const tester = new PgConnectionTester();

    await expect(tester.testConnection(connection)).resolves.toBe(true);
    await expect(
      tester.testConnection(makeConnection({ id: 'missing-schema', schema: 'missing_schema' }))
    ).resolves.toBe(false);
    await expect(
      tester.testConnection(makeConnection({ id: 'all-schemas', schema: null }))
    ).resolves.toBe(true);
  });

  it('fetches normalized procedure identity arguments', async () => {
    if (runtimeUnavailableMessage) {
      console.warn(`Skipping PostgreSQL integration test: ${runtimeUnavailableMessage}`);
      return;
    }

    const logWarnSpy = jest.spyOn(logger, 'logWarn').mockImplementation(() => {});
    const logErrorSpy = jest.spyOn(logger, 'logError').mockImplementation(() => {});

    const provider = new PgSchemaProvider();
    const schema = await provider.fetchSchema(connection);
    const procedure = schema.objects.find((object) => object.type === 'PROCEDURE');

    expect(logWarnSpy).not.toHaveBeenCalled();
    expect(logErrorSpy).not.toHaveBeenCalled();

    logWarnSpy.mockRestore();
    logErrorSpy.mockRestore();

    expect(procedure).toMatchObject({
      name: 'app_schema.log_action(action_text character varying)',
      objectName: 'log_action(action_text character varying)',
      pgObjectName: 'log_action',
      arguments: 'action_text character varying',
    });
  });
});
