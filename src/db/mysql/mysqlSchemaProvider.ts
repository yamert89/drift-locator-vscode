import mysql from 'mysql2/promise';
import { DbConnection, DatabaseObject, DatabaseSchema } from '../../core/types';
import { SchemaProvider } from '../../providers/schemaProvider';
import * as objects from './mysqlObjects';
import { logError, logWarn, sanitizeConnection } from '../../services/logger';

const SYSTEM_SCHEMAS = ['information_schema', 'mysql', 'performance_schema', 'sys'];

type QueryRow = Record<string, any>;

export class MysqlSchemaProvider implements SchemaProvider {
  async fetchSchema(connection: DbConnection): Promise<DatabaseSchema> {
    let client: mysql.Connection | undefined;

    try {
      client = await mysql.createConnection({
        host: connection.host,
        port: connection.port,
        database: connection.database,
        user: connection.username,
        password: connection.password ?? '',
        connectTimeout: 10000,
      });

      return await this.fetchSchemaFromClient(client, connection.schema);
    } catch (error) {
      logError('MySQL schema fetch failed', error, {
        connection: sanitizeConnection(connection),
      });
      throw error;
    } finally {
      await client?.end().catch(() => {
        /* ignore */
      });
    }
  }

  private async fetchSchemaFromClient(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<DatabaseSchema> {
    const result: DatabaseObject[] = [];

    await this.fetchSafely('schemas', async () => {
      const schemas = await this.fetchSchemas(client, schemaName);
      result.push(...schemas);
    });
    await this.fetchSafely('tables', async () => {
      const tables = await this.fetchTables(client, schemaName);
      result.push(...tables);
    });
    await this.fetchSafely('views', async () => {
      const views = await this.fetchViews(client, schemaName);
      result.push(...views);
    });
    await this.fetchSafely('routines', async () => {
      const routines = await this.fetchRoutines(client, schemaName);
      result.push(...routines);
    });
    await this.fetchSafely('triggers', async () => {
      const triggers = await this.fetchTriggers(client, schemaName);
      result.push(...triggers);
    });
    await this.fetchSafely('events', async () => {
      const events = await this.fetchEvents(client, schemaName);
      result.push(...events);
    });
    await this.fetchSafely('grants', async () => {
      const grants = await this.fetchGrants(client, schemaName);
      result.push(...grants);
    });
    await this.fetchSafely('users', async () => {
      const users = await this.fetchUsers(client);
      result.push(...users);
    });

    return new DatabaseSchema(result);
  }

  private async fetchSafely(section: string, action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      logWarn(`Failed to fetch MySQL ${section}`, error);
    }
  }

  private async queryRows(
    client: mysql.Connection,
    sql: string,
    params: unknown[] = []
  ): Promise<QueryRow[]> {
    const [rows] = await client.query(sql, params);
    return rows as QueryRow[];
  }

  private schemaFilterClause(column: string, schemaName: string | null): string {
    return schemaName
      ? `AND ${column} = ?`
      : `AND ${column} NOT IN (${SYSTEM_SCHEMAS.map(() => '?').join(', ')})`;
  }

  private schemaFilterParams(schemaName: string | null): unknown[] {
    return schemaName ? [schemaName] : SYSTEM_SCHEMAS;
  }

  private async fetchSchemas(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<DatabaseObject[]> {
    const rows = await this.queryRows(
      client,
      `
        SELECT schema_name AS schema_name
        FROM information_schema.schemata
        WHERE 1 = 1 ${this.schemaFilterClause('schema_name', schemaName)}
        ORDER BY schema_name
      `,
      this.schemaFilterParams(schemaName)
    );

    return rows.map((row) => objects.createMysqlSchema(row.schema_name));
  }

  private async fetchTables(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<DatabaseObject[]> {
    const columnsByTable = await this.fetchColumns(client, schemaName);
    const indexesByTable = await this.fetchIndexes(client, schemaName);
    const constraintsByTable = await this.fetchConstraints(client, schemaName);
    const partitionsByTable = await this.fetchPartitions(client, schemaName);

    const rows = await this.queryRows(
      client,
      `
        SELECT
          table_schema AS schema_name,
          table_name AS table_name
        FROM information_schema.tables
        WHERE table_type = 'BASE TABLE'
          ${this.schemaFilterClause('table_schema', schemaName)}
        ORDER BY table_schema, table_name
      `,
      this.schemaFilterParams(schemaName)
    );

    return rows.map((row) => {
      const key = `${row.schema_name}|${row.table_name}`;
      return objects.createMysqlTable(
        row.schema_name,
        row.table_name,
        columnsByTable.get(key) ?? [],
        indexesByTable.get(key) ?? [],
        constraintsByTable.get(key) ?? [],
        partitionsByTable.get(key) ?? []
      );
    });
  }

  private async fetchColumns(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<Map<string, DatabaseObject[]>> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               table_schema AS schema_name,
               table_name AS table_name,
               column_name AS column_name,
               column_type AS column_type,
               is_nullable AS is_nullable,
               column_default AS column_default,
               ordinal_position AS ordinal_position,
               extra AS extra,
               generation_expression AS generation_expression
        FROM information_schema.columns
        WHERE 1 = 1 ${this.schemaFilterClause('table_schema', schemaName)}
        ORDER BY table_schema, table_name, ordinal_position
      `,
      this.schemaFilterParams(schemaName)
    );

    const columnsByTable = new Map<string, DatabaseObject[]>();
    for (const row of rows) {
      const key = `${row.schema_name}|${row.table_name}`;
      const list = columnsByTable.get(key) ?? [];
      list.push(
        objects.createMysqlColumn(
          row.column_name,
          row.column_type,
          row.is_nullable === 'YES',
          row.column_default ?? null,
          Number(row.ordinal_position),
          row.extra ?? '',
          row.generation_expression ?? null
        )
      );
      columnsByTable.set(key, list);
    }

    return columnsByTable;
  }

  private async fetchIndexes(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<Map<string, DatabaseObject[]>> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               table_schema AS schema_name,
               table_name AS table_name,
               index_name AS index_name,
               non_unique AS non_unique,
               index_type AS index_type,
               seq_in_index AS seq_in_index,
               column_name AS column_name
        FROM information_schema.statistics
        WHERE 1 = 1 ${this.schemaFilterClause('table_schema', schemaName)}
        ORDER BY table_schema, table_name, index_name, seq_in_index
      `,
      this.schemaFilterParams(schemaName)
    );

    const indexColumns = new Map<string, string[]>();
    const indexMeta = new Map<
      string,
      {
        tableSchema: string;
        tableName: string;
        indexName: string;
        nonUnique: number;
        indexType: string;
      }
    >();

    for (const row of rows) {
      const key = `${row.schema_name}|${row.table_name}|${row.index_name}`;
      const columns = indexColumns.get(key) ?? [];
      columns.push(row.column_name);
      indexColumns.set(key, columns);
      if (!indexMeta.has(key)) {
        indexMeta.set(key, {
          tableSchema: row.schema_name,
          tableName: row.table_name,
          indexName: row.index_name,
          nonUnique: Number(row.non_unique),
          indexType: row.index_type,
        });
      }
    }

    const indexesByTable = new Map<string, DatabaseObject[]>();
    for (const [key, meta] of indexMeta) {
      const tableKey = `${meta.tableSchema}|${meta.tableName}`;
      const list = indexesByTable.get(tableKey) ?? [];
      list.push(
        objects.createMysqlIndex(
          meta.indexName,
          indexColumns.get(key) ?? [],
          meta.nonUnique === 0,
          meta.indexType
        )
      );
      indexesByTable.set(tableKey, list);
    }

    return indexesByTable;
  }

  private async fetchConstraints(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<Map<string, DatabaseObject[]>> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               tc.table_schema AS schema_name,
               tc.table_name AS table_name,
               tc.constraint_name AS constraint_name,
               tc.constraint_type AS constraint_type,
               GROUP_CONCAT(kcu.column_name ORDER BY kcu.ordinal_position SEPARATOR ',') AS column_names,
               rc.referenced_table_name AS referenced_table_name,
               GROUP_CONCAT(kcu.referenced_column_name ORDER BY kcu.ordinal_position SEPARATOR ',') AS referenced_column_names
        FROM information_schema.table_constraints tc
        LEFT JOIN information_schema.key_column_usage kcu
          ON tc.constraint_schema = kcu.constraint_schema
         AND tc.table_name = kcu.table_name
         AND tc.constraint_name = kcu.constraint_name
        LEFT JOIN information_schema.referential_constraints rc
          ON tc.constraint_schema = rc.constraint_schema
         AND tc.constraint_name = rc.constraint_name
        WHERE 1 = 1 ${this.schemaFilterClause('tc.table_schema', schemaName)}
        GROUP BY tc.table_schema, tc.table_name, tc.constraint_name, tc.constraint_type, rc.referenced_table_name
        ORDER BY tc.table_schema, tc.table_name, tc.constraint_name
      `,
      this.schemaFilterParams(schemaName)
    );

    const constraintsByTable = new Map<string, DatabaseObject[]>();
    for (const row of rows) {
      const key = `${row.schema_name}|${row.table_name}`;
      const list = constraintsByTable.get(key) ?? [];
      let definition = row.constraint_type;
      if (row.constraint_type === 'PRIMARY KEY') {
        definition = `PRIMARY KEY (${row.column_names ?? ''})`;
      } else if (row.constraint_type === 'UNIQUE') {
        definition = `UNIQUE (${row.column_names ?? ''})`;
      } else if (row.constraint_type === 'FOREIGN KEY') {
        definition = `FOREIGN KEY (${row.column_names ?? ''}) REFERENCES ${row.referenced_table_name ?? 'unknown'} (${row.referenced_column_names ?? ''})`;
      } else if (row.constraint_type === 'CHECK') {
        definition = 'CHECK (...)';
      }

      list.push(
        objects.createMysqlConstraint(row.constraint_name, row.constraint_type, definition)
      );
      constraintsByTable.set(key, list);
    }

    return constraintsByTable;
  }

  private async fetchViews(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<DatabaseObject[]> {
    const viewRows = await this.queryRows(
      client,
      `
        SELECT
          table_schema AS schema_name,
          table_name AS view_name,
          view_definition AS view_definition_text
        FROM information_schema.views
        WHERE 1 = 1 ${this.schemaFilterClause('table_schema', schemaName)}
        ORDER BY table_schema, table_name
      `,
      this.schemaFilterParams(schemaName)
    );

    const columnsByView = await this.fetchViewColumns(client, schemaName);

    return viewRows.map((row) =>
      objects.createMysqlView(
        row.schema_name,
        row.view_name,
        row.view_definition_text ?? null,
        columnsByView.get(`${row.schema_name}|${row.view_name}`) ?? []
      )
    );
  }

  private async fetchViewColumns(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<Map<string, DatabaseObject[]>> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               c.table_schema AS schema_name,
               c.table_name AS view_name,
               c.column_name AS column_name,
               c.column_type AS column_type,
               c.is_nullable AS is_nullable,
               c.column_default AS column_default,
               c.ordinal_position AS ordinal_position,
               c.extra AS extra,
               c.generation_expression AS generation_expression
        FROM information_schema.columns c
        INNER JOIN information_schema.views v
          ON c.table_schema = v.table_schema
         AND c.table_name = v.table_name
        WHERE 1 = 1 ${this.schemaFilterClause('c.table_schema', schemaName)}
        ORDER BY c.table_schema, c.table_name, c.ordinal_position
      `,
      this.schemaFilterParams(schemaName)
    );

    const columnsByView = new Map<string, DatabaseObject[]>();
    for (const row of rows) {
      const key = `${row.schema_name}|${row.view_name}`;
      const list = columnsByView.get(key) ?? [];
      list.push(
        objects.createMysqlColumn(
          row.column_name,
          row.column_type,
          row.is_nullable === 'YES',
          row.column_default ?? null,
          Number(row.ordinal_position),
          row.extra ?? '',
          row.generation_expression ?? null
        )
      );
      columnsByView.set(key, list);
    }

    return columnsByView;
  }

  private async fetchRoutines(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<DatabaseObject[]> {
    const parametersByRoutine = await this.fetchRoutineParameters(client, schemaName);
    const rows = await this.queryRows(
      client,
      `
        SELECT
               routine_schema AS schema_name,
               routine_name AS routine_name,
               routine_type AS routine_type,
               routine_definition AS routine_definition,
               dtd_identifier AS dtd_identifier
        FROM information_schema.routines
        WHERE 1 = 1 ${this.schemaFilterClause('routine_schema', schemaName)}
        ORDER BY routine_schema, routine_name
      `,
      this.schemaFilterParams(schemaName)
    );

    return rows.map((row) =>
      objects.createMysqlRoutine(
        row.schema_name,
        row.routine_name,
        row.routine_type,
        row.routine_definition ?? null,
        row.dtd_identifier ?? null,
        parametersByRoutine.get(`${row.schema_name}|${row.routine_name}`) ?? []
      )
    );
  }

  private async fetchRoutineParameters(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<Map<string, DatabaseObject[]>> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               specific_schema AS schema_name,
               specific_name AS routine_name,
               parameter_name AS parameter_name,
               parameter_mode AS parameter_mode,
               data_type AS data_type,
               ordinal_position AS ordinal_position
        FROM information_schema.parameters
        WHERE ordinal_position > 0
          ${this.schemaFilterClause('specific_schema', schemaName)}
        ORDER BY specific_schema, specific_name, ordinal_position
      `,
      this.schemaFilterParams(schemaName)
    );

    const parametersByRoutine = new Map<string, DatabaseObject[]>();
    for (const row of rows) {
      const key = `${row.schema_name}|${row.routine_name}`;
      const list = parametersByRoutine.get(key) ?? [];
      list.push(
        objects.createMysqlRoutineParameter(
          row.parameter_name ?? `param${row.ordinal_position}`,
          row.parameter_mode ?? null,
          row.data_type ?? null,
          Number(row.ordinal_position)
        )
      );
      parametersByRoutine.set(key, list);
    }

    return parametersByRoutine;
  }

  private async fetchTriggers(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<DatabaseObject[]> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               trigger_schema AS schema_name,
               trigger_name AS trigger_name,
               event_object_table AS event_object_table,
               action_timing AS action_timing,
               event_manipulation AS event_manipulation,
               action_statement AS action_statement
        FROM information_schema.triggers
        WHERE 1 = 1 ${this.schemaFilterClause('trigger_schema', schemaName)}
        ORDER BY trigger_schema, trigger_name
      `,
      this.schemaFilterParams(schemaName)
    );

    return rows.map((row) =>
      objects.createMysqlTrigger(
        row.schema_name,
        row.trigger_name,
        row.event_object_table,
        row.action_timing,
        row.event_manipulation,
        row.action_statement
      )
    );
  }

  private async fetchEvents(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<DatabaseObject[]> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               event_schema AS schema_name,
               event_name AS event_name,
               event_definition AS event_definition,
               event_type AS event_type,
               status AS status
        FROM information_schema.events
        WHERE 1 = 1 ${this.schemaFilterClause('event_schema', schemaName)}
        ORDER BY event_schema, event_name
      `,
      this.schemaFilterParams(schemaName)
    );

    return rows.map((row) =>
      objects.createMysqlEvent(
        row.schema_name,
        row.event_name,
        row.event_definition ?? null,
        row.event_type,
        row.status
      )
    );
  }

  private async fetchPartitions(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<Map<string, DatabaseObject[]>> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               table_schema AS schema_name,
               table_name AS table_name,
               partition_name AS partition_name,
               partition_method AS partition_method,
               partition_expression AS partition_expression,
               partition_description AS partition_description
        FROM information_schema.partitions
        WHERE partition_name IS NOT NULL
          ${this.schemaFilterClause('table_schema', schemaName)}
        ORDER BY table_schema, table_name, partition_ordinal_position
      `,
      this.schemaFilterParams(schemaName)
    );

    const partitionsByTable = new Map<string, DatabaseObject[]>();
    for (const row of rows) {
      const key = `${row.schema_name}|${row.table_name}`;
      const list = partitionsByTable.get(key) ?? [];
      list.push(
        objects.createMysqlPartition(
          row.partition_name,
          row.partition_method ?? null,
          row.partition_expression ?? null,
          row.partition_description ?? null
        )
      );
      partitionsByTable.set(key, list);
    }

    return partitionsByTable;
  }

  private async fetchGrants(
    client: mysql.Connection,
    schemaName: string | null
  ): Promise<DatabaseObject[]> {
    const grants: DatabaseObject[] = [];

    const userPrivileges = await this.queryRows(
      client,
      `
        SELECT
               grantee AS grantee,
               privilege_type AS privilege_type,
               is_grantable AS is_grantable
        FROM information_schema.user_privileges
        ORDER BY grantee, privilege_type
      `
    );
    for (const row of userPrivileges) {
      grants.push(
        objects.createMysqlGrant(
          'GLOBAL',
          row.grantee,
          row.privilege_type,
          row.is_grantable === 'YES'
        )
      );
    }

    const schemaPrivileges = await this.queryRows(
      client,
      `
        SELECT
               grantee AS grantee,
               privilege_type AS privilege_type,
               is_grantable AS is_grantable,
               table_schema AS schema_name
        FROM information_schema.schema_privileges
        WHERE 1 = 1 ${this.schemaFilterClause('table_schema', schemaName)}
        ORDER BY grantee, table_schema, privilege_type
      `,
      this.schemaFilterParams(schemaName)
    );
    for (const row of schemaPrivileges) {
      grants.push(
        objects.createMysqlGrant(
          `SCHEMA:${row.schema_name}`,
          row.grantee,
          row.privilege_type,
          row.is_grantable === 'YES'
        )
      );
    }

    const tablePrivileges = await this.queryRows(
      client,
      `
        SELECT
               grantee AS grantee,
               privilege_type AS privilege_type,
               is_grantable AS is_grantable,
               table_schema AS schema_name,
               table_name AS table_name
        FROM information_schema.table_privileges
        WHERE 1 = 1 ${this.schemaFilterClause('table_schema', schemaName)}
        ORDER BY grantee, table_schema, table_name, privilege_type
      `,
      this.schemaFilterParams(schemaName)
    );
    for (const row of tablePrivileges) {
      grants.push(
        objects.createMysqlGrant(
          `TABLE:${row.schema_name}.${row.table_name}`,
          row.grantee,
          row.privilege_type,
          row.is_grantable === 'YES'
        )
      );
    }

    return grants;
  }

  private async fetchUsers(client: mysql.Connection): Promise<DatabaseObject[]> {
    const rows = await this.queryRows(
      client,
      `
        SELECT
               user AS user_name,
               host AS host_name
        FROM mysql.user
        ORDER BY user, host
      `
    );

    return rows.map((row) => objects.createMysqlUser(row.user_name, row.host_name));
  }
}
