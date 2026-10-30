import { Database } from 'sqlite';
import { DbConnection, DatabaseObject, DatabaseSchema } from '../../core/types';
import { SchemaProvider } from '../../providers/schemaProvider';
import { logError, sanitizeConnection } from '../../services/logger';
import { openSqliteDatabase } from './sqliteConnectionTester';
import * as objects from './sqliteObjects';

interface SqliteMasterRow {
  type: 'table' | 'view' | 'trigger' | 'index';
  name: string;
  tbl_name: string | null;
  sql: string | null;
}

interface SqliteColumnRow {
  name: string;
  type: string | null;
  notnull: number;
  dflt_value: string | null;
  pk: number;
  hidden: number;
}

interface SqliteIndexListRow {
  name: string;
  unique: number;
  origin: string;
  partial: number;
}

interface SqliteIndexInfoRow {
  seqno: number;
  cid: number;
  name: string | null;
  desc: number;
  key: number;
}

interface SqliteForeignKeyRow {
  id: number;
  seq: number;
  table: string;
  from: string;
  to: string;
  on_update: string;
  on_delete: string;
  match: string;
}

function normalizeSql(sql: string | null | undefined): string {
  return sql?.replace(/\s+/g, ' ').trim() ?? '';
}

function escapePragmaIdentifier(name: string): string {
  return name.replace(/'/g, "''");
}

function extractWhereClause(definition: string): string | null {
  const marker = ' WHERE ';
  const index = definition.indexOf(marker);
  return index >= 0 ? definition.slice(index + marker.length).trim() : null;
}

export class SqliteSchemaProvider implements SchemaProvider {
  async fetchSchema(connection: DbConnection): Promise<DatabaseSchema> {
    let database: Database | undefined;

    try {
      database = await openSqliteDatabase(connection.filePath);
      return await this.fetchSchemaFromDatabase(database);
    } catch (error) {
      logError('SQLite schema fetch failed', error, {
        connection: sanitizeConnection(connection),
      });
      throw error;
    } finally {
      await database?.close().catch(() => {
        /* ignore */
      });
    }
  }

  private async fetchSchemaFromDatabase(database: Database): Promise<DatabaseSchema> {
    const objectRows = await database.all<SqliteMasterRow[]>(
      `
        SELECT type, name, tbl_name, sql
        FROM sqlite_master
        WHERE type IN ('table', 'view', 'trigger', 'index')
          AND name NOT LIKE 'sqlite_%'
        ORDER BY type, name
      `
    );

    const result: DatabaseObject[] = [];
    const tables: Array<{ name: string; sql: string | null }> = [];

    for (const row of objectRows) {
      if (row.type === 'table') {
        tables.push({ name: row.name, sql: row.sql });
      } else if (row.type === 'view') {
        result.push(objects.createSqliteView(row.name, normalizeSql(row.sql)));
      } else if (row.type === 'trigger') {
        result.push(objects.createSqliteTrigger(row.name, row.tbl_name, normalizeSql(row.sql)));
      }
    }

    for (const table of tables) {
      result.push(await this.fetchTable(database, table.name, table.sql));
    }

    return new DatabaseSchema(result);
  }

  private async fetchTable(
    database: Database,
    tableName: string,
    sql: string | null
  ): Promise<DatabaseObject> {
    const normalizedSql = normalizeSql(sql);
    return objects.createSqliteTable(
      tableName,
      normalizedSql,
      normalizedSql.toUpperCase().includes('WITHOUT ROWID'),
      normalizedSql.toUpperCase().includes('STRICT'),
      await this.fetchColumns(database, tableName),
      await this.fetchIndexes(database, tableName),
      await this.fetchForeignKeys(database, tableName)
    );
  }

  private async fetchColumns(database: Database, tableName: string): Promise<DatabaseObject[]> {
    const escapedTableName = escapePragmaIdentifier(tableName);
    const rows = await database.all<SqliteColumnRow[]>(`PRAGMA table_xinfo('${escapedTableName}')`);

    return rows.map((row) =>
      objects.createSqliteColumn(
        row.name,
        row.type ?? '',
        row.notnull === 0,
        row.dflt_value,
        row.pk,
        row.hidden
      )
    );
  }

  private async fetchIndexes(database: Database, tableName: string): Promise<DatabaseObject[]> {
    const escapedTableName = escapePragmaIdentifier(tableName);
    const rows = await database.all<SqliteIndexListRow[]>(
      `PRAGMA index_list('${escapedTableName}')`
    );

    return Promise.all(
      rows.map(async (row) => {
        const definition = normalizeSql(await this.findMasterSql(database, 'index', row.name));
        return objects.createSqliteIndex(
          row.name,
          tableName,
          row.unique === 1,
          row.origin,
          row.partial === 1,
          extractWhereClause(definition),
          definition,
          await this.fetchIndexColumns(database, row.name)
        );
      })
    );
  }

  private async fetchIndexColumns(
    database: Database,
    indexName: string
  ): Promise<DatabaseObject[]> {
    const escapedIndexName = escapePragmaIdentifier(indexName);
    const rows = await database.all<SqliteIndexInfoRow[]>(
      `PRAGMA index_xinfo('${escapedIndexName}')`
    );

    return rows
      .filter((row) => row.key !== 0)
      .map((row) =>
        objects.createSqliteIndexColumn(
          row.name ?? `<expr:${row.seqno}>`,
          row.seqno,
          row.cid,
          row.desc === 1
        )
      );
  }

  private async fetchForeignKeys(database: Database, tableName: string): Promise<DatabaseObject[]> {
    const escapedTableName = escapePragmaIdentifier(tableName);
    const rows = await database.all<SqliteForeignKeyRow[]>(
      `PRAGMA foreign_key_list('${escapedTableName}')`
    );

    const groupedRows = new Map<number, SqliteForeignKeyRow[]>();
    for (const row of rows) {
      const current = groupedRows.get(row.id) ?? [];
      current.push(row);
      groupedRows.set(row.id, current);
    }

    return Array.from(groupedRows.values()).map((group) => {
      const ordered = group.slice().sort((left, right) => left.seq - right.seq);
      const first = ordered[0];
      return objects.createSqliteForeignKey(
        first.id,
        tableName,
        first.table,
        ordered.map((row) => row.from),
        ordered.map((row) => row.to),
        first.on_update,
        first.on_delete,
        first.match
      );
    });
  }

  private async findMasterSql(
    database: Database,
    type: SqliteMasterRow['type'],
    name: string
  ): Promise<string | null> {
    const row = await database.get<{ sql: string | null }>(
      'SELECT sql FROM sqlite_master WHERE type = ? AND name = ?',
      type,
      name
    );
    return row?.sql ?? null;
  }
}
