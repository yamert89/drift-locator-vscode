import { DatabaseObject } from '../../core/types';

export function createSqliteTable(
  tableName: string,
  createSql: string,
  withoutRowId: boolean,
  strict: boolean,
  columns: DatabaseObject[],
  indexes: DatabaseObject[],
  foreignKeys: DatabaseObject[]
): DatabaseObject {
  return {
    name: tableName,
    type: 'TABLE',
    objectName: tableName,
    createSql,
    withoutRowId,
    strict,
    children: [...columns, ...indexes, ...foreignKeys],
  } as DatabaseObject;
}

export function createSqliteColumn(
  columnName: string,
  dataType: string,
  isNullable: boolean,
  defaultValue: string | null,
  primaryKeyPosition: number,
  hidden: number
): DatabaseObject {
  return {
    name: columnName,
    type: 'COLUMN',
    objectName: columnName,
    columnName,
    dataType,
    isNullable,
    defaultValue,
    primaryKeyPosition,
    hidden,
  } as DatabaseObject;
}

export function createSqliteIndex(
  indexName: string,
  tableName: string,
  isUnique: boolean,
  origin: string,
  isPartial: boolean,
  whereClause: string | null,
  definition: string,
  columns: DatabaseObject[]
): DatabaseObject {
  return {
    name: indexName,
    type: 'INDEX',
    objectName: indexName,
    tableName,
    isUnique,
    origin,
    isPartial,
    whereClause,
    definition,
    children: columns,
  } as DatabaseObject;
}

export function createSqliteIndexColumn(
  columnName: string,
  seqno: number,
  cid: number,
  isDescending: boolean
): DatabaseObject {
  return {
    name: columnName,
    type: 'INDEX_COLUMN',
    objectName: columnName,
    seqno,
    cid,
    isDescending,
  } as DatabaseObject;
}

export function createSqliteForeignKey(
  foreignKeyId: number,
  tableName: string,
  referencedTable: string,
  fromColumns: string[],
  toColumns: string[],
  onUpdate: string,
  onDelete: string,
  match: string
): DatabaseObject {
  return {
    name: `${tableName}:fk:${foreignKeyId}`,
    type: 'FOREIGN_KEY',
    objectName: `${referencedTable}(${fromColumns.join(',')})`,
    foreignKeyId,
    tableName,
    referencedTable,
    fromColumns,
    toColumns,
    onUpdate,
    onDelete,
    match,
  } as DatabaseObject;
}

export function createSqliteView(viewName: string, definition: string): DatabaseObject {
  return {
    name: viewName,
    type: 'VIEW',
    objectName: viewName,
    definition,
  } as DatabaseObject;
}

export function createSqliteTrigger(
  triggerName: string,
  tableName: string | null,
  definition: string
): DatabaseObject {
  return {
    name: triggerName,
    type: 'TRIGGER',
    objectName: triggerName,
    tableName,
    definition,
  } as DatabaseObject;
}
