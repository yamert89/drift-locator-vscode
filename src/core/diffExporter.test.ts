jest.mock(
  'vscode',
  () => ({
    window: {
      createOutputChannel: jest.fn(() => ({
        appendLine: jest.fn(),
        show: jest.fn(),
      })),
    },
  }),
  { virtual: true }
);

import { DatabaseSchema, DatabaseObject } from './types';
import {
  schemaToText,
  diffToText,
  exportSchemaToFile,
  exportDiffToFile,
  SchemaReportMetadata,
} from './diffExporter';
import { compareSchemas } from './schemaComparator';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

function makeObj(name: string, type: string, children?: DatabaseObject[]): DatabaseObject {
  return { name, type, children, objectName: name };
}

describe('schemaToText', () => {
  const networkMetadata: SchemaReportMetadata = {
    connectionName: 'primary-db',
    endpoint: 'db.example:5432/appdb',
    scope: 'public',
  };

  it('renders empty schema', () => {
    const schema = new DatabaseSchema([]);
    const text = schemaToText(schema, networkMetadata);
    expect(text).toContain('=== Database Schema ===');
    expect(text).toContain('Connection: primary-db');
    expect(text).toContain('Endpoint: db.example:5432/appdb');
    expect(text).toContain('Schema: public');
    expect(text).toContain('Total objects: 0');
  });

  it('renders objects sorted by type then name', () => {
    const schema = new DatabaseSchema([
      makeObj('b_table', 'TABLE', [makeObj('id', 'COLUMN'), makeObj('name', 'COLUMN')]),
      makeObj('public', 'SCHEMA'),
      makeObj('a_view', 'VIEW'),
      makeObj('a_table', 'TABLE'),
    ]);
    const text = schemaToText(schema);
    const lines = text.split('\n');
    const typeLines = lines.filter((l) => l.startsWith('['));
    expect(typeLines[0]).toBe('[TABLE] a_table');
    expect(typeLines[1]).toBe('[TABLE] b_table');
    expect(typeLines[2]).toBe('[VIEW] a_view');
    expect(text).not.toContain('[SCHEMA] public');
    expect(text).toContain('Total objects: 3');
  });

  it('does not throw when a child object is missing a name', () => {
    const schema = new DatabaseSchema([
      {
        name: 'users',
        type: 'TABLE',
        objectName: 'users',
        children: [
          makeObj('id', 'COLUMN'),
          {
            name: undefined as unknown as string,
            type: 'PARAMETER',
            objectName: undefined as unknown as string,
          },
        ],
      },
    ]);

    expect(() => schemaToText(schema)).not.toThrow();
  });

  it('renders sqlite metadata without schema scope', () => {
    const schema = new DatabaseSchema([makeObj('users', 'TABLE')]);
    const text = schemaToText(schema, {
      connectionName: 'local-sqlite',
      endpoint: '/tmp/local.db',
    });

    expect(text).toContain('Connection: local-sqlite');
    expect(text).toContain('Endpoint: /tmp/local.db');
    expect(text).not.toContain('Schema:');
  });
});

describe('diffToText', () => {
  it('renders diff with added and removed', () => {
    const source = new DatabaseSchema([makeObj('t1', 'TABLE')]);
    const target = new DatabaseSchema([makeObj('t2', 'TABLE')]);
    const diff = compareSchemas(source, target);
    const text = diffToText(diff);
    expect(text).toContain('=== Added Objects ===');
    expect(text).toContain('- TABLE: t2');
    expect(text).toContain('=== Removed Objects ===');
    expect(text).toContain('- TABLE: t1');
    expect(text).toContain('=== Modified Objects ===');
    expect(text).toContain('(none)');
  });

  it('renders modified objects with details', () => {
    const source = new DatabaseSchema([
      { name: 't1', type: 'TABLE', children: [makeObj('id', 'COLUMN')] },
    ]);
    const target = new DatabaseSchema([
      { name: 't1', type: 'TABLE', children: [makeObj('id', 'COLUMN'), makeObj('name', 'COLUMN')] },
    ]);
    const diff = compareSchemas(source, target);
    const text = diffToText(diff);
    expect(text).toContain('Object: t1 (TABLE)');
    expect(text).toContain('--- Old version ---');
    expect(text).toContain('--- New version ---');
  });
});

describe('export functions', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-locator-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('exports schema to file', async () => {
    const schema = new DatabaseSchema([makeObj('t1', 'TABLE')]);
    const filePath = path.join(tmpDir, 'schema.txt');
    await exportSchemaToFile(schema, filePath, {
      connectionName: 'primary-db',
      endpoint: 'db.example:5432/appdb',
      scope: 'public',
    });
    const content = fs.readFileSync(filePath, 'utf-8');
    expect(content).toContain('Connection: primary-db');
    expect(content).toContain('Endpoint: db.example:5432/appdb');
    expect(content).toContain('Schema: public');
    expect(content).toContain('[TABLE] t1');
  });

  it('exports diff to file', async () => {
    const source = new DatabaseSchema([makeObj('t1', 'TABLE')]);
    const target = new DatabaseSchema([makeObj('t2', 'TABLE')]);
    const diff = compareSchemas(source, target);
    const filePath = path.join(tmpDir, 'diff.txt');
    await exportDiffToFile(diff, filePath);
    const content = fs.readFileSync(filePath, 'utf-8');
    expect(content).toContain('=== Added Objects ===');
    expect(content).toContain('=== Removed Objects ===');
  });
});
