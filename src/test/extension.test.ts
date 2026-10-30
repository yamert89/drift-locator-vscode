import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import mysql from 'mysql2/promise';
import { after, before, beforeEach, suite, test } from 'mocha';
import { Client } from 'pg';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import { DbConnection, DatabaseType } from '../core/types';
import { ConnectionItem } from '../ui/connectionTreeProvider';

suite('Drift Locator UI Integration', function () {
  this.timeout(240_000);

  const extensionId = 'yamert89.drift-locator';
  const resultsFileName = '.vscode-test-results.json';
  let workspacePath = '';
  let postgresContainer: StartedTestContainer;
  let mysqlContainer: StartedTestContainer;

  before(async () => {
    const extension = vscode.extensions.getExtension(extensionId);
    assert.ok(extension, `Extension ${extensionId} should be available`);
    await extension.activate();

    workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
    assert.ok(workspacePath, 'Workspace folder should be available');

    postgresContainer = await new GenericContainer('postgres:17-alpine')
      .withEnvironment({
        POSTGRES_DB: 'appdb',
        POSTGRES_PASSWORD: 'postgres',
        POSTGRES_USER: 'postgres',
      })
      .withExposedPorts(5432)
      .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/i))
      .start();

    const pgClient = new Client({
      host: postgresContainer.getHost(),
      port: postgresContainer.getMappedPort(5432),
      database: 'appdb',
      user: 'postgres',
      password: 'postgres',
    });
    await pgClient.connect();
    await pgClient.query(`
      CREATE SCHEMA source_schema;
      CREATE SCHEMA target_schema;

      CREATE TABLE source_schema.users (
        id INT PRIMARY KEY,
        email TEXT NOT NULL
      );

      CREATE TABLE target_schema.users (
        id INT PRIMARY KEY,
        email TEXT NOT NULL,
        display_name TEXT
      );
    `);
    await pgClient.end();

    mysqlContainer = await new GenericContainer('mysql:8.0')
      .withEnvironment({
        MYSQL_DATABASE: 'appdb_a',
        MYSQL_ROOT_PASSWORD: 'root',
      })
      .withExposedPorts(3306)
      .withWaitStrategy(Wait.forLogMessage(/ready for connections/i))
      .start();

    const mysqlSource = await mysql.createConnection({
      host: mysqlContainer.getHost(),
      port: mysqlContainer.getMappedPort(3306),
      database: 'appdb_a',
      user: 'root',
      password: 'root',
      multipleStatements: true,
    });
    await mysqlSource.query(`
      CREATE TABLE users (
        id INT PRIMARY KEY,
        email VARCHAR(255) NOT NULL
      );
      CREATE DATABASE appdb_b;
    `);
    await mysqlSource.end();

    const mysqlTarget = await mysql.createConnection({
      host: mysqlContainer.getHost(),
      port: mysqlContainer.getMappedPort(3306),
      database: 'appdb_b',
      user: 'root',
      password: 'root',
    });
    await mysqlTarget.query(`
      CREATE TABLE users (
        id INT PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        display_name VARCHAR(255)
      )
    `);
    await mysqlTarget.end();
  });

  beforeEach(async () => {
    await cleanupWorkspace({ removeResults: true });
    writeResults({ startedAt: new Date().toISOString(), completedTests: [] });
  });

  after(async () => {
    await cleanupWorkspace({ removeResults: false });
    await mysqlContainer?.stop().catch(() => undefined);
    await postgresContainer?.stop().catch(() => undefined);
  });

  test('creates two PostgreSQL connections and compares them', async () => {
    const suffix = `${Date.now()}`;
    const sourceName = `pg-source-${suffix}`;
    const targetName = `pg-target-${suffix}`;

    await addConnectionViaUi({
      name: sourceName,
      dbType: DatabaseType.PostgreSQL,
      host: postgresContainer.getHost(),
      port: postgresContainer.getMappedPort(5432),
      database: 'appdb',
      schema: 'source_schema',
      username: 'postgres',
      password: 'postgres',
    });

    await addConnectionViaUi({
      name: targetName,
      dbType: DatabaseType.PostgreSQL,
      host: postgresContainer.getHost(),
      port: postgresContainer.getMappedPort(5432),
      database: 'appdb',
      schema: 'target_schema',
      username: 'postgres',
      password: 'postgres',
    });

    const stored = await waitForStoredConnections(2);
    const source = withPassword(findConnection(stored, sourceName), 'postgres');
    const target = withPassword(findConnection(stored, targetName), 'postgres');

    const diffCalls = await compareConnectionsViaUi([source, target]);
    assert.strictEqual(diffCalls.length, 1);

    const reportDir = await waitForLatestReportDir();
    const sourceFile = path.join(reportDir, `${sourceName}.txt`);
    const targetFile = path.join(reportDir, `${targetName}.txt`);
    assert.ok(fs.existsSync(sourceFile));
    assert.ok(fs.existsSync(targetFile));

    const sourceText = fs.readFileSync(sourceFile, 'utf-8');
    const targetText = fs.readFileSync(targetFile, 'utf-8');
    assert.ok(sourceText.includes(`Connection: ${sourceName}`));
    assert.ok(targetText.includes(`Connection: ${targetName}`));
    assert.ok(
      sourceText.includes(
        `Endpoint: ${postgresContainer.getHost()}:${postgresContainer.getMappedPort(5432)}/appdb`
      )
    );
    assert.ok(
      targetText.includes(
        `Endpoint: ${postgresContainer.getHost()}:${postgresContainer.getMappedPort(5432)}/appdb`
      )
    );
    assert.ok(sourceText.includes('Schema: source_schema'));
    assert.ok(targetText.includes('Schema: target_schema'));
    assert.notStrictEqual(sourceText, targetText);
    markTestCompleted(DatabaseType.PostgreSQL);
  });

  test('creates two MySQL connections and compares them', async () => {
    const suffix = `${Date.now()}`;
    const sourceName = `mysql-source-${suffix}`;
    const targetName = `mysql-target-${suffix}`;

    await addConnectionViaUi({
      name: sourceName,
      dbType: DatabaseType.MySQL,
      host: mysqlContainer.getHost(),
      port: mysqlContainer.getMappedPort(3306),
      database: 'appdb_a',
      schema: null,
      username: 'root',
      password: 'root',
    });

    await addConnectionViaUi({
      name: targetName,
      dbType: DatabaseType.MySQL,
      host: mysqlContainer.getHost(),
      port: mysqlContainer.getMappedPort(3306),
      database: 'appdb_b',
      schema: null,
      username: 'root',
      password: 'root',
    });

    const stored = await waitForStoredConnections(2);
    const source = withPassword(findConnection(stored, sourceName), 'root');
    const target = withPassword(findConnection(stored, targetName), 'root');

    const diffCalls = await compareConnectionsViaUi([source, target]);
    assert.strictEqual(diffCalls.length, 1);

    const reportDir = await waitForLatestReportDir();
    const sourceFile = path.join(reportDir, `${sourceName}.txt`);
    const targetFile = path.join(reportDir, `${targetName}.txt`);
    assert.ok(fs.existsSync(sourceFile));
    assert.ok(fs.existsSync(targetFile));

    const sourceText = fs.readFileSync(sourceFile, 'utf-8');
    const targetText = fs.readFileSync(targetFile, 'utf-8');
    assert.ok(sourceText.includes(`Connection: ${sourceName}`));
    assert.ok(targetText.includes(`Connection: ${targetName}`));
    assert.ok(
      sourceText.includes(
        `Endpoint: ${mysqlContainer.getHost()}:${mysqlContainer.getMappedPort(3306)}/appdb_a`
      )
    );
    assert.ok(
      targetText.includes(
        `Endpoint: ${mysqlContainer.getHost()}:${mysqlContainer.getMappedPort(3306)}/appdb_b`
      )
    );
    assert.ok(sourceText.includes('Schema: appdb_a'));
    assert.ok(targetText.includes('Schema: appdb_b'));
    assert.notStrictEqual(sourceText, targetText);
    markTestCompleted(DatabaseType.MySQL);
  });

  test('distinguishes reports when PostgreSQL schema names are identical', async () => {
    const suffix = `${Date.now()}`;
    const sourceName = `pg-same-schema-source-${suffix}`;
    const targetName = `pg-same-schema-target-${suffix}`;

    await addConnectionViaUi({
      name: sourceName,
      dbType: DatabaseType.PostgreSQL,
      host: postgresContainer.getHost(),
      port: postgresContainer.getMappedPort(5432),
      database: 'appdb',
      schema: 'public',
      username: 'postgres',
      password: 'postgres',
    });

    await addConnectionViaUi({
      name: targetName,
      dbType: DatabaseType.PostgreSQL,
      host: postgresContainer.getHost(),
      port: postgresContainer.getMappedPort(5432),
      database: 'appdb',
      schema: 'public',
      username: 'postgres',
      password: 'postgres',
    });

    const stored = await waitForStoredConnections(2);
    const source = withPassword(findConnection(stored, sourceName), 'postgres');
    const target = withPassword(findConnection(stored, targetName), 'postgres');

    await compareConnectionsViaUi([source, target]);

    const reportDir = await waitForLatestReportDir();
    const sourceText = fs.readFileSync(path.join(reportDir, `${sourceName}.txt`), 'utf-8');
    const targetText = fs.readFileSync(path.join(reportDir, `${targetName}.txt`), 'utf-8');

    assert.ok(sourceText.includes('Schema: public'));
    assert.ok(targetText.includes('Schema: public'));
    assert.ok(sourceText.includes(`Connection: ${sourceName}`));
    assert.ok(targetText.includes(`Connection: ${targetName}`));
    assert.notStrictEqual(sourceText, targetText);
  });

  async function addConnectionViaUi(connection: {
    name: string;
    dbType: DatabaseType;
    host: string;
    port: number;
    database: string;
    schema: string | null;
    username: string;
    password: string;
    filePath?: string;
  }): Promise<void> {
    const inputValues = [
      connection.name,
      connection.host,
      `${connection.port}`,
      connection.database,
    ];
    if (connection.dbType === DatabaseType.PostgreSQL) {
      inputValues.push(connection.schema ?? 'public');
    }
    inputValues.push(connection.username, connection.password);

    await withMockedPrompts(
      inputValues,
      [
        {
          label: connection.dbType === DatabaseType.PostgreSQL ? 'PostgreSQL' : 'MySQL',
          dbType: connection.dbType,
        },
        'Yes',
      ],
      async () => {
        await vscode.commands.executeCommand('driftLocator.addConnection');
      }
    );
  }

  async function compareConnectionsViaUi(connections: DbConnection[]): Promise<unknown[][]> {
    const diffCalls: unknown[][] = [];
    const originalExecuteCommand = vscode.commands.executeCommand.bind(vscode.commands);
    (
      vscode.commands as unknown as {
        executeCommand: typeof vscode.commands.executeCommand;
      }
    ).executeCommand = (async (...args: unknown[]) => {
      if (args[0] === 'vscode.diff') {
        diffCalls.push(args);
      }
      return originalExecuteCommand(args[0] as string, ...(args.slice(1) as []));
    }) as typeof vscode.commands.executeCommand;

    try {
      await originalExecuteCommand(
        'driftLocator.compareConnections',
        undefined,
        connections.map((connection) => new ConnectionItem(connection))
      );
      await waitFor(() => diffCalls.length === 1, 30_000, 'Diff view was not opened');
      return diffCalls;
    } finally {
      (
        vscode.commands as unknown as {
          executeCommand: typeof vscode.commands.executeCommand;
        }
      ).executeCommand = originalExecuteCommand;
    }
  }

  async function withMockedPrompts<T>(
    inputValues: string[],
    quickPickValues: unknown[],
    action: () => Promise<T>
  ): Promise<T> {
    const originalShowInputBox = vscode.window.showInputBox;
    const originalShowQuickPick = vscode.window.showQuickPick;
    const originalShowInformationMessage = vscode.window.showInformationMessage;
    const originalShowErrorMessage = vscode.window.showErrorMessage;

    let inputIndex = 0;
    let quickPickIndex = 0;

    (vscode.window as unknown as { showInputBox: typeof vscode.window.showInputBox }).showInputBox =
      (async () => inputValues[inputIndex++]) as typeof vscode.window.showInputBox;
    (
      vscode.window as unknown as { showQuickPick: typeof vscode.window.showQuickPick }
    ).showQuickPick = (async () =>
      quickPickValues[quickPickIndex++] as never) as typeof vscode.window.showQuickPick;
    (
      vscode.window as unknown as {
        showInformationMessage: typeof vscode.window.showInformationMessage;
      }
    ).showInformationMessage = (async () =>
      undefined) as typeof vscode.window.showInformationMessage;
    (
      vscode.window as unknown as {
        showErrorMessage: typeof vscode.window.showErrorMessage;
      }
    ).showErrorMessage = (async (message: string) => {
      throw new Error(`Unexpected VS Code error message: ${message}`);
    }) as typeof vscode.window.showErrorMessage;

    try {
      return await action();
    } finally {
      (
        vscode.window as unknown as { showInputBox: typeof vscode.window.showInputBox }
      ).showInputBox = originalShowInputBox;
      (
        vscode.window as unknown as { showQuickPick: typeof vscode.window.showQuickPick }
      ).showQuickPick = originalShowQuickPick;
      (
        vscode.window as unknown as {
          showInformationMessage: typeof vscode.window.showInformationMessage;
        }
      ).showInformationMessage = originalShowInformationMessage;
      (
        vscode.window as unknown as {
          showErrorMessage: typeof vscode.window.showErrorMessage;
        }
      ).showErrorMessage = originalShowErrorMessage;
    }
  }

  async function cleanupWorkspace(options: { removeResults: boolean }): Promise<void> {
    fs.rmSync(path.join(workspacePath, '.driftLocator'), { recursive: true, force: true });
    if (options.removeResults) {
      fs.rmSync(path.join(workspacePath, resultsFileName), { force: true });
    }
    await waitFor(
      () => !fs.existsSync(path.join(workspacePath, '.driftLocator')),
      5_000,
      'Workspace cleanup did not finish'
    );
  }

  function writeResults(results: { startedAt: string; completedTests: string[] }): void {
    fs.writeFileSync(path.join(workspacePath, resultsFileName), JSON.stringify(results, null, 2));
  }

  function markTestCompleted(testName: string): void {
    const file = path.join(workspacePath, resultsFileName);
    const current = JSON.parse(fs.readFileSync(file, 'utf-8')) as {
      startedAt: string;
      completedTests: string[];
    };
    current.completedTests.push(testName);
    fs.writeFileSync(file, JSON.stringify(current, null, 2));
  }

  async function waitForStoredConnections(expectedCount: number): Promise<DbConnection[]> {
    const file = path.join(workspacePath, '.driftLocator', 'system', 'connections.json');
    await waitFor(
      () => {
        if (!fs.existsSync(file)) {
          return false;
        }
        const stored = JSON.parse(fs.readFileSync(file, 'utf-8')) as DbConnection[];
        return stored.length === expectedCount;
      },
      30_000,
      `Expected ${expectedCount} stored connections`
    );

    return JSON.parse(fs.readFileSync(file, 'utf-8')) as DbConnection[];
  }

  async function waitForLatestReportDir(): Promise<string> {
    const driftDir = path.join(workspacePath, '.driftLocator');
    await waitFor(
      () => {
        if (!fs.existsSync(driftDir)) {
          return false;
        }
        return fs
          .readdirSync(driftDir, { withFileTypes: true })
          .some((entry) => entry.isDirectory() && entry.name !== 'system');
      },
      30_000,
      'Comparison report directory was not created'
    );

    const dirs = fs
      .readdirSync(driftDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== 'system')
      .map((entry) => path.join(driftDir, entry.name))
      .sort();

    return dirs[dirs.length - 1];
  }

  function findConnection(connections: DbConnection[], name: string): DbConnection {
    const connection = connections.find((item) => item.name === name);
    assert.ok(connection, `Connection ${name} should exist`);
    return connection!;
  }

  function withPassword(connection: DbConnection, password: string): DbConnection {
    return { ...connection, password };
  }

  async function waitFor(
    predicate: () => boolean | Promise<boolean>,
    timeoutMs: number,
    errorMessage: string
  ): Promise<void> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      if (await predicate()) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(errorMessage);
  }
});
