import { DatabaseObject } from '../../core/types';

function pgName(schema: string, pgObjectName: string): string {
    return `${schema}.${pgObjectName}`;
}

export function createPostgresTable(
    schema: string,
    pgObjectName: string,
    columns: DatabaseObject[],
    indexes: DatabaseObject[],
    constraints: DatabaseObject[]
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'TABLE',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        children: [...columns, ...indexes, ...constraints],
    } as DatabaseObject;
}

export function createPostgresColumn(
    columnName: string,
    dataType: string,
    isNullable: boolean,
    defaultValue: string | null,
    ordinalPosition: number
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
    } as DatabaseObject;
}

export function createPostgresIndex(
    indexName: string,
    indexDefinition: string,
    isUnique: boolean
): DatabaseObject {
    return {
        name: indexName,
        type: 'INDEX',
        objectName: indexName,
        indexName,
        indexDefinition,
        isUnique,
    } as DatabaseObject;
}

export function createPostgresConstraint(
    constraintName: string,
    constraintType: string,
    definition: string
): DatabaseObject {
    return {
        name: constraintName,
        type: 'CONSTRAINT',
        objectName: constraintName,
        constraintName,
        constraintType,
        definition,
    } as DatabaseObject;
}

export function createPostgresView(
    schema: string,
    pgObjectName: string,
    columns: DatabaseObject[]
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'VIEW',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        children: columns,
    } as DatabaseObject;
}

export function createPostgresFunction(
    schema: string,
    pgObjectName: string,
    returnType: string,
    args: string,
    language: string
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'FUNCTION',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        returnType,
        arguments: args,
        language,
    } as DatabaseObject;
}

export function createPostgresProcedure(
    schema: string,
    pgObjectName: string,
    args: string,
    language: string
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'PROCEDURE',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        arguments: args,
        language,
    } as DatabaseObject;
}

export function createPostgresSequence(
    schema: string,
    pgObjectName: string,
    dataType: string,
    startValue: number,
    increment: number
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'SEQUENCE',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        dataType,
        startValue,
        increment,
    } as DatabaseObject;
}

export function createPostgresTrigger(
    schema: string,
    pgObjectName: string,
    tableName: string,
    event: string,
    timing: string,
    func: string,
    definition: string
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'TRIGGER',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        tableName,
        event,
        timing,
        function: func,
        definition,
    } as DatabaseObject;
}

export function createPostgresMaterializedView(
    schema: string,
    pgObjectName: string,
    columns: DatabaseObject[],
    definition: string | null
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'MATERIALIZED_VIEW',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        children: columns,
        definition,
    } as DatabaseObject;
}

export function createPostgresEnumType(
    schema: string,
    pgObjectName: string,
    values: string[]
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'ENUM',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        values,
    } as DatabaseObject;
}

export function createPostgresDomain(
    schema: string,
    pgObjectName: string,
    baseType: string,
    nullable: boolean,
    defaultValue: string | null,
    checkConstraint: string | null
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'DOMAIN',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        baseType,
        nullable,
        defaultValue,
        checkConstraint,
    } as DatabaseObject;
}

export function createPostgresExtension(
    pgObjectName: string,
    schema: string,
    version: string
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'EXTENSION',
        objectName: pgObjectName,
        pgObjectName,
        schema,
        version,
    } as DatabaseObject;
}

export function createPostgresRule(
    schema: string,
    pgObjectName: string,
    tableName: string,
    event: string,
    definition: string
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'RULE',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        tableName,
        event,
        definition,
    } as DatabaseObject;
}

export function createPostgresPolicy(
    schema: string,
    pgObjectName: string,
    tableName: string,
    command: string,
    permissive: boolean,
    roles: string[],
    usingExpression: string | null,
    withCheckExpression: string | null
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'POLICY',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        tableName,
        command,
        permissive,
        roles,
        usingExpression,
        withCheckExpression,
    } as DatabaseObject;
}

export function createPostgresGrant(
    grantor: string,
    grantee: string,
    objectType: string,
    objectSchema: string,
    targetObjectName: string,
    privilege: string,
    isGrantable: boolean
): DatabaseObject {
    return {
        name: `${grantor}->${grantee}:${objectType}:${objectSchema}.${targetObjectName}:${privilege}`,
        type: 'GRANT',
        objectName: `${grantor}->${grantee}:${objectType}:${objectSchema}.${targetObjectName}:${privilege}`,
        grantor,
        grantee,
        objectType,
        objectSchema,
        targetObjectName,
        privilege,
        isGrantable,
    } as DatabaseObject;
}

export function createPostgresTablespace(
    pgObjectName: string,
    location: string,
    options: Record<string, string> | null
): DatabaseObject {
    return {
        name: pgObjectName,
        type: 'TABLESPACE',
        objectName: pgObjectName,
        pgObjectName,
        location,
        options,
    } as DatabaseObject;
}

export function createPostgresRole(
    pgObjectName: string,
    isSuperuser: boolean,
    canCreateDb: boolean,
    canCreateRole: boolean,
    canLogin: boolean,
    validUntil: string | null
): DatabaseObject {
    return {
        name: pgObjectName,
        type: 'ROLE',
        objectName: pgObjectName,
        pgObjectName,
        isSuperuser,
        canCreateDb,
        canCreateRole,
        canLogin,
        validUntil,
    } as DatabaseObject;
}

export function createPostgresSchemaObject(
    schemaName: string,
    owner: string
): DatabaseObject {
    return {
        name: schemaName,
        type: 'SCHEMA',
        objectName: schemaName,
        schemaName,
        owner,
    } as DatabaseObject;
}

export function createPostgresForeignTable(
    schema: string,
    pgObjectName: string,
    columns: DatabaseObject[],
    serverName: string,
    options: Record<string, string> | null
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'FOREIGN_TABLE',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        children: columns,
        serverName,
        options,
    } as DatabaseObject;
}

export function createPostgresPublication(
    pgObjectName: string,
    tables: string[],
    forAllTables: boolean,
    publish: string[]
): DatabaseObject {
    return {
        name: pgObjectName,
        type: 'PUBLICATION',
        objectName: pgObjectName,
        pgObjectName,
        tables,
        forAllTables,
        publish,
    } as DatabaseObject;
}

export function createPostgresSubscription(
    pgObjectName: string,
    connection: string,
    publicationNames: string[],
    enabled: boolean
): DatabaseObject {
    return {
        name: pgObjectName,
        type: 'SUBSCRIPTION',
        objectName: pgObjectName,
        pgObjectName,
        connection,
        publicationNames,
        enabled,
    } as DatabaseObject;
}

export function createPostgresComment(
    objectType: string,
    objectSchema: string,
    commentedObjectName: string,
    comment: string
): DatabaseObject {
    return {
        name: `${objectType}:${objectSchema}.${commentedObjectName}`,
        type: 'COMMENT',
        objectName: commentedObjectName,
        objectType,
        objectSchema,
        commentedObjectName,
        comment,
    } as DatabaseObject;
}

export function createPostgresPartition(
    schema: string,
    pgObjectName: string,
    parentTable: string,
    partitionKey: string,
    partitionBound: string
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'PARTITION',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        parentTable,
        partitionKey,
        partitionBound,
    } as DatabaseObject;
}

export function createPostgresAggregate(
    schema: string,
    pgObjectName: string,
    argumentTypes: string,
    stateType: string,
    sfunc: string,
    finalfunc: string | null,
    initcond: string | null
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'AGGREGATE',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        argumentTypes,
        stateType,
        sfunc,
        finalfunc,
        initcond,
    } as DatabaseObject;
}

export function createPostgresOperator(
    schema: string,
    pgObjectName: string,
    leftType: string | null,
    rightType: string | null,
    func: string,
    commutator: string | null,
    negator: string | null
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'OPERATOR',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        leftType,
        rightType,
        function: func,
        commutator,
        negator,
    } as DatabaseObject;
}

export function createPostgresCast(
    sourceType: string,
    targetType: string,
    func: string | null,
    context: string
): DatabaseObject {
    return {
        name: `${sourceType}->${targetType}`,
        type: 'CAST',
        objectName: `${sourceType}->${targetType}`,
        sourceType,
        targetType,
        function: func,
        context,
    } as DatabaseObject;
}

export function createPostgresFTSConfiguration(
    schema: string,
    pgObjectName: string,
    parser: string,
    dictionaries: Record<string, string>
): DatabaseObject {
    return {
        name: pgName(schema, pgObjectName),
        type: 'FTS_CONFIGURATION',
        objectName: pgObjectName,
        schema,
        pgObjectName,
        parser,
        dictionaries,
    } as DatabaseObject;
}
