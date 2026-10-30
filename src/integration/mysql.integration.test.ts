import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import mysql from 'mysql2/promise';
import { DatabaseType, DbConnection } from '../core/types';
import { MysqlConnectionTester } from '../db/mysql/mysqlConnectionTester';
import { MysqlSchemaProvider } from '../db/mysql/mysqlSchemaProvider';

jest.setTimeout(180000);

describe('MySQL integration', () => {
  const mysqlVersion = process.env.MYSQL_VERSION || '8.0';
  let container: StartedTestContainer;
  let setupClient: mysql.Connection;
  let connection: DbConnection;
  let runtimeUnavailableMessage: string | undefined;

  async function connectWithRetry(config: mysql.ConnectionOptions): Promise<mysql.Connection> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      let client: mysql.Connection | undefined;
      try {
        client = await mysql.createConnection(config);
        await client.query('SELECT 1');
        return client;
      } catch (error) {
        lastError = error;
        await client?.end().catch(() => {
          /* ignore */
        });
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to connect to MySQL container after retries');
  }

  beforeAll(async () => {
    try {
      container = await new GenericContainer(`mysql:${mysqlVersion}`)
        .withEnvironment({
          MYSQL_ROOT_PASSWORD: 'root',
          MYSQL_DATABASE: 'appdb',
        })
        .withExposedPorts(3306)
        .withWaitStrategy(Wait.forLogMessage(/ready for connections/i))
        .start();

      connection = {
        id: 'mysql-test',
        name: 'mysql-test',
        host: container.getHost(),
        port: container.getMappedPort(3306),
        database: 'appdb',
        schema: 'appdb',
        username: 'root',
        filePath: '',
        password: 'root',
        savePassword: false,
        isValid: true,
        dbType: DatabaseType.MySQL,
      };

      setupClient = await connectWithRetry({
        host: connection.host,
        port: connection.port,
        database: connection.database,
        user: connection.username,
        password: connection.password,
        multipleStatements: true,
      });

      await setupClient.query(`
        CREATE TABLE users (
          id INT PRIMARY KEY AUTO_INCREMENT,
          email VARCHAR(255) NOT NULL UNIQUE,
          score INT DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT chk_users_score CHECK (score >= 0)
        )
      `);
      await setupClient.query(`
        CREATE TABLE audit_log (
          id INT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        PARTITION BY HASH(id) PARTITIONS 2
      `);
      await setupClient.query(`
        CREATE TABLE orders (
          id INT PRIMARY KEY AUTO_INCREMENT,
          user_id INT NOT NULL,
          CONSTRAINT fk_orders_users FOREIGN KEY (user_id) REFERENCES users(id)
        )
      `);
      await setupClient.query(`
        CREATE VIEW active_users AS
        SELECT id, email FROM users WHERE score >= 0
      `);
      await setupClient.query(`
        CREATE FUNCTION user_count() RETURNS INT DETERMINISTIC RETURN (
          SELECT COUNT(*) FROM users
        )
      `);
      await setupClient.query(`
        CREATE PROCEDURE touch_users()
        SELECT COUNT(*) FROM users
      `);
      await setupClient.query(`
        CREATE TRIGGER users_before_insert
        BEFORE INSERT ON users
        FOR EACH ROW
        SET NEW.score = COALESCE(NEW.score, 0)
      `);
      await setupClient.query(`
        CREATE EVENT prune_audit_log
        ON SCHEDULE AT CURRENT_TIMESTAMP + INTERVAL 1 HOUR
        DO DELETE FROM audit_log WHERE id < 0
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

  it('validates connections and fetches normalized schema metadata', async () => {
    if (runtimeUnavailableMessage) {
      console.warn(`Skipping MySQL integration test: ${runtimeUnavailableMessage}`);
      return;
    }

    const tester = new MysqlConnectionTester();
    const provider = new MysqlSchemaProvider();

    await expect(tester.testConnection(connection)).resolves.toBe(true);

    const schema = await provider.fetchSchema(connection);
    const objectNames = schema.objects.map((object) => `${object.type}:${object.name}`);

    expect(objectNames).toEqual(
      expect.arrayContaining([
        'SCHEMA:appdb',
        'TABLE:appdb.users',
        'TABLE:appdb.orders',
        'TABLE:appdb.audit_log',
        'VIEW:appdb.active_users',
        'FUNCTION:appdb.user_count',
        'PROCEDURE:appdb.touch_users',
        'TRIGGER:appdb.users_before_insert',
        'EVENT:appdb.prune_audit_log',
      ])
    );

    const activeUsersView = schema.objects.find(
      (object) => object.type === 'VIEW' && object.name === 'appdb.active_users'
    );
    expect(activeUsersView?.objectName).toBe('active_users');
    expect(activeUsersView?.children?.map((child) => child.name)).toEqual(['id', 'email']);

    const usersTable = schema.objects.find(
      (object) => object.type === 'TABLE' && object.name === 'appdb.users'
    );
    expect(
      usersTable?.children?.some((child) => child.type === 'COLUMN' && child.name === 'email')
    ).toBe(true);
    expect(usersTable?.children?.some((child) => child.type === 'INDEX' && !!child.name)).toBe(
      true
    );
    expect(usersTable?.children?.some((child) => child.type === 'CONSTRAINT' && !!child.name)).toBe(
      true
    );
    expect(usersTable?.objectName).toBe('users');

    const auditTable = schema.objects.find(
      (object) => object.type === 'TABLE' && object.name === 'appdb.audit_log'
    );
    expect(auditTable?.children?.some((child) => child.type === 'PARTITION')).toBe(true);
    expect(auditTable?.objectName).toBe('audit_log');

    expect(
      schema.objects.some(
        (object) => object.type === 'FUNCTION' && object.objectName === 'user_count'
      )
    ).toBe(true);
    expect(
      schema.objects.some(
        (object) => object.type === 'PROCEDURE' && object.objectName === 'touch_users'
      )
    ).toBe(true);
    expect(
      schema.objects.some(
        (object) => object.type === 'TRIGGER' && object.objectName === 'users_before_insert'
      )
    ).toBe(true);
    expect(
      schema.objects.some(
        (object) => object.type === 'EVENT' && object.objectName === 'prune_audit_log'
      )
    ).toBe(true);
    expect(schema.objects.some((object) => object.type === 'GRANT' && !!object.name)).toBe(true);
    expect(schema.objects.some((object) => object.type === 'USER' && !!object.name)).toBe(true);
  });
});
