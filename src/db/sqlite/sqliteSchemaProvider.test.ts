import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import { compareSchemas } from '../../core/schemaComparator';
import { DatabaseType, DbConnection } from '../../core/types';
import * as logger from '../../services/logger';
import { SqliteConnectionTester } from './sqliteConnectionTester';
import { SqliteSchemaProvider } from './sqliteSchemaProvider';

beforeAll(async () => {
  if (process.env.SQLITE_EXPECTED_VERSION) {
    const database = await open({ filename: ':memory:', driver: sqlite3.Database });
    try {
      const row = await database.get<{ version: string }>('SELECT sqlite_version() AS version');
      expect(row?.version).toBe(process.env.SQLITE_EXPECTED_VERSION);
    } finally {
      await database.close();
    }
  }
});

async function createDatabase(
  filePath: string,
  statements: string[],
  pragmas: string[] = ['PRAGMA foreign_keys = ON']
): Promise<void> {
  const database = await open({
    filename: filePath,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE,
  });

  try {
    for (const pragma of pragmas) {
      await database.exec(pragma);
    }
    for (const statement of statements) {
      await database.exec(statement);
    }
  } finally {
    await database.close();
  }
}

function sqliteConnection(filePath: string): DbConnection {
  return {
    id: path.basename(filePath),
    name: path.basename(filePath),
    host: '',
    port: 0,
    database: '',
    schema: null,
    username: '',
    filePath,
    savePassword: false,
    isValid: true,
    dbType: DatabaseType.SQLite,
  };
}

describe('SqliteConnectionTester', () => {
  const tester = new SqliteConnectionTester();

  async function expectRejectedConnection(filePath: string, expectedError: unknown): Promise<void> {
    const connection = sqliteConnection(filePath);
    const logErrorSpy = jest.spyOn(logger, 'logError').mockImplementationOnce(() => {});

    try {
      await expect(tester.testConnection(connection)).resolves.toBe(false);
      expect(logErrorSpy).toHaveBeenCalledTimes(1);
      expect(logErrorSpy).toHaveBeenCalledWith('SQLite connection test failed', expectedError, {
        connection: logger.sanitizeConnection(connection),
      });
    } finally {
      logErrorSpy.mockRestore();
    }
  }

  it('accepts readable sqlite files', async () => {
    const filePath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'drift-sqlite-')),
      'db.sqlite'
    );
    await createDatabase(filePath, ['CREATE TABLE sample (id INTEGER PRIMARY KEY)']);

    await expect(tester.testConnection(sqliteConnection(filePath))).resolves.toBe(true);
  });

  it('rejects missing paths', async () => {
    const filePath = path.join(os.tmpdir(), `missing-${Date.now()}.sqlite`);

    await expectRejectedConnection(
      filePath,
      expect.objectContaining({ message: `SQLite database file does not exist: ${filePath}` })
    );
  });

  it('rejects non-file paths', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-sqlite-dir-'));

    await expectRejectedConnection(
      directory,
      expect.objectContaining({
        message: `SQLite database path must point to a file: ${directory}`,
      })
    );
  });

  it('rejects unreadable files', async () => {
    const filePath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'drift-sqlite-unreadable-')),
      'db.sqlite'
    );
    await createDatabase(filePath, ['CREATE TABLE sample (id INTEGER PRIMARY KEY)']);
    fs.chmodSync(filePath, 0o000);

    try {
      await expectRejectedConnection(filePath, expect.objectContaining({ code: 'EACCES' }));
    } finally {
      fs.chmodSync(filePath, 0o644);
    }
  });
});

describe('SqliteSchemaProvider', () => {
  const provider = new SqliteSchemaProvider();

  it('fetches tables columns indexes foreign keys views and triggers', async () => {
    const filePath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'drift-sqlite-')),
      'db.sqlite'
    );
    await createDatabase(filePath, [
      `
        CREATE TABLE departments (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL UNIQUE
        )
      `,
      `
        CREATE TABLE employees (
          id INTEGER PRIMARY KEY,
          department_id INTEGER NOT NULL,
          email TEXT NOT NULL,
          salary INTEGER DEFAULT 100 CHECK (salary >= 0),
          email_domain TEXT GENERATED ALWAYS AS (substr(email, instr(email, '@') + 1)) STORED,
          FOREIGN KEY(department_id) REFERENCES departments(id) ON DELETE CASCADE
        ) STRICT
      `,
      'CREATE UNIQUE INDEX idx_employees_email ON employees(email)',
      'CREATE INDEX idx_employees_domain_expr ON employees(substr(email, 1, 3)) WHERE email IS NOT NULL',
      'CREATE VIEW employee_view AS SELECT id, email FROM employees',
      `
        CREATE TRIGGER employees_ai
        AFTER INSERT ON employees
        BEGIN
          UPDATE employees SET salary = COALESCE(NEW.salary, 100) WHERE id = NEW.id;
        END
      `,
    ]);

    const schema = await provider.fetchSchema(sqliteConnection(filePath));
    const objectNames = schema.objects.map((object) => `${object.type}:${object.name}`);

    expect(objectNames).toEqual(
      expect.arrayContaining([
        'TABLE:departments',
        'TABLE:employees',
        'VIEW:employee_view',
        'TRIGGER:employees_ai',
      ])
    );

    const employeesTable = schema.objects.find(
      (object) => object.type === 'TABLE' && object.name === 'employees'
    );
    expect(employeesTable).toBeDefined();
    expect((employeesTable as any).strict).toBe(true);
    expect((employeesTable as any).createSql).toContain('CHECK');
    expect(
      (employeesTable as any).children.some(
        (child: any) => child.name === 'email_domain' && child.hidden > 0
      )
    ).toBe(true);
    expect(
      (employeesTable as any).children.some(
        (child: any) =>
          child.type === 'INDEX' && child.name === 'idx_employees_domain_expr' && child.isPartial
      )
    ).toBe(true);
    expect(
      (employeesTable as any).children.some(
        (child: any) =>
          child.type === 'FOREIGN_KEY' &&
          child.referencedTable === 'departments' &&
          child.onDelete === 'CASCADE'
      )
    ).toBe(true);
  });

  it('detects ddl-only table and partial index changes', async () => {
    const sourcePath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'drift-sqlite-source-')),
      'source.sqlite'
    );
    const targetPath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'drift-sqlite-target-')),
      'target.sqlite'
    );

    await createDatabase(sourcePath, ['CREATE TABLE sample (id INTEGER PRIMARY KEY, name TEXT)']);
    await createDatabase(targetPath, [
      'CREATE TABLE sample (id INTEGER PRIMARY KEY, name TEXT CHECK(length(name) > 1)) STRICT, WITHOUT ROWID',
      'CREATE TABLE added_table (id INTEGER PRIMARY KEY)',
      'CREATE INDEX idx_sample_name ON sample(name) WHERE name IS NOT NULL',
      'CREATE VIEW sample_view AS SELECT id FROM sample',
    ]);

    const sourceSchema = await provider.fetchSchema(sqliteConnection(sourcePath));
    const targetSchema = await provider.fetchSchema(sqliteConnection(targetPath));
    const diff = compareSchemas(sourceSchema, targetSchema);

    expect(diff.added.some((object) => object.name === 'added_table')).toBe(true);
    expect(diff.added.some((object) => object.name === 'sample_view')).toBe(true);
    expect(
      diff.modified.some(
        ([sourceObject, targetObject]) =>
          sourceObject.name === 'sample' &&
          (targetObject as any).strict === true &&
          (targetObject as any).withoutRowId === true
      )
    ).toBe(true);
  });

  it('ignores internal sqlite objects', async () => {
    const filePath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'drift-sqlite-')),
      'db.sqlite'
    );
    await createDatabase(filePath, [
      'CREATE TABLE sample (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT)',
    ]);

    const schema = await provider.fetchSchema(sqliteConnection(filePath));

    expect(schema.objects.some((object) => object.name.startsWith('sqlite_'))).toBe(false);
  });
});
