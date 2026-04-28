import { DatabaseObject } from '../../core/types';

function mysqlName(schema: string, objectName: string): string {
  return `${schema}.${objectName}`;
}

export function createMysqlSchema(schema: string): DatabaseObject {
  return {
    name: schema,
    type: 'SCHEMA',
    objectName: schema,
    schema,
  } as DatabaseObject;
}

export function createMysqlTable(
  schema: string,
  tableName: string,
  columns: DatabaseObject[],
  indexes: DatabaseObject[],
  constraints: DatabaseObject[],
  partitions: DatabaseObject[]
): DatabaseObject {
  return {
    name: mysqlName(schema, tableName),
    type: 'TABLE',
    objectName: tableName,
    schema,
    children: [...columns, ...indexes, ...constraints, ...partitions],
  } as DatabaseObject;
}

export function createMysqlColumn(
  columnName: string,
  dataType: string,
  isNullable: boolean,
  defaultValue: string | null,
  ordinalPosition: number,
  extra: string,
  generationExpression: string | null
): DatabaseObject {
  return {
    name: columnName,
    type: 'COLUMN',
    objectName: columnName,
    columnName,
    dataType,
    isNullable,
    defaultValue,
    ordinalPosition,
    extra,
    generationExpression,
  } as DatabaseObject;
}

export function createMysqlIndex(
  indexName: string,
  columns: string[],
  isUnique: boolean,
  indexType: string
): DatabaseObject {
  return {
    name: indexName,
    type: 'INDEX',
    objectName: indexName,
    columns,
    isUnique,
    indexType,
  } as DatabaseObject;
}

export function createMysqlConstraint(
  constraintName: string,
  constraintType: string,
  definition: string
): DatabaseObject {
  return {
    name: constraintName,
    type: 'CONSTRAINT',
    objectName: constraintName,
    constraintType,
    definition,
  } as DatabaseObject;
}

export function createMysqlView(
  schema: string,
  viewName: string,
  definition: string | null,
  columns: DatabaseObject[]
): DatabaseObject {
  return {
    name: mysqlName(schema, viewName),
    type: 'VIEW',
    objectName: viewName,
    schema,
    definition,
    children: columns,
  } as DatabaseObject;
}

export function createMysqlRoutine(
  schema: string,
  routineName: string,
  routineType: 'FUNCTION' | 'PROCEDURE',
  definition: string | null,
  dataType: string | null,
  parameters: DatabaseObject[]
): DatabaseObject {
  return {
    name: mysqlName(schema, routineName),
    type: routineType,
    objectName: routineName,
    schema,
    definition,
    dataType,
    children: parameters,
  } as DatabaseObject;
}

export function createMysqlRoutineParameter(
  parameterName: string,
  mode: string | null,
  dataType: string | null,
  ordinalPosition: number
): DatabaseObject {
  return {
    name: parameterName,
    type: 'PARAMETER',
    objectName: parameterName,
    mode,
    dataType,
    ordinalPosition,
  } as DatabaseObject;
}

export function createMysqlTrigger(
  schema: string,
  triggerName: string,
  eventObjectTable: string,
  actionTiming: string,
  eventManipulation: string,
  actionStatement: string
): DatabaseObject {
  return {
    name: mysqlName(schema, triggerName),
    type: 'TRIGGER',
    objectName: triggerName,
    schema,
    eventObjectTable,
    actionTiming,
    eventManipulation,
    actionStatement,
  } as DatabaseObject;
}

export function createMysqlEvent(
  schema: string,
  eventName: string,
  eventDefinition: string | null,
  eventType: string,
  status: string
): DatabaseObject {
  return {
    name: mysqlName(schema, eventName),
    type: 'EVENT',
    objectName: eventName,
    schema,
    eventDefinition,
    eventType,
    status,
  } as DatabaseObject;
}

export function createMysqlPartition(
  partitionName: string,
  method: string | null,
  expression: string | null,
  description: string | null
): DatabaseObject {
  return {
    name: partitionName,
    type: 'PARTITION',
    objectName: partitionName,
    method,
    expression,
    description,
  } as DatabaseObject;
}

export function createMysqlGrant(
  grantScope: string,
  grantee: string,
  privilegeType: string,
  isGrantable: boolean
): DatabaseObject {
  return {
    name: `${grantScope}:${grantee}:${privilegeType}`,
    type: 'GRANT',
    objectName: `${grantScope}:${grantee}:${privilegeType}`,
    grantScope,
    grantee,
    privilegeType,
    isGrantable,
  } as DatabaseObject;
}

export function createMysqlUser(user: string, host: string): DatabaseObject {
  return {
    name: `${user}@${host}`,
    type: 'USER',
    objectName: `${user}@${host}`,
    user,
    host,
  } as DatabaseObject;
}
