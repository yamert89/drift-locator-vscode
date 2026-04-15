import { Client } from 'pg';
import { SchemaProvider } from '../../providers/schemaProvider';
import { DbConnection, DatabaseObject, DatabaseSchema } from '../../core/types';
import * as objects from './pgObjects';

export class PgSchemaProvider implements SchemaProvider {
    async fetchSchema(connection: DbConnection): Promise<DatabaseSchema> {
        const client = new Client({
            host: connection.host,
            port: connection.port,
            database: connection.database,
            user: connection.username,
            password: connection.password ?? '',
            connectionTimeoutMillis: 10000,
        });

        try {
            await client.connect();
            const result = await this.fetchSchemaFromClient(client, connection.schema);
            return result;
        } finally {
            await client.end().catch(() => { /* ignore */ });
        }
    }

    private async fetchSchemaFromClient(client: Client, schemaName: string | null): Promise<DatabaseSchema> {
        const objs: DatabaseObject[] = [];
        await this.fetchSafely('tables', () => this.fetchTables(client, objs, schemaName));
        await this.fetchSafely('views', () => this.fetchViews(client, objs, schemaName));
        await this.fetchSafely('functions', () => this.fetchFunctions(client, objs, schemaName));
        await this.fetchSafely('procedures', () => this.fetchProcedures(client, objs, schemaName));
        await this.fetchSafely('sequences', () => this.fetchSequences(client, objs, schemaName));
        await this.fetchSafely('triggers', () => this.fetchTriggers(client, objs, schemaName));
        await this.fetchSafely('materialized views', () => this.fetchMaterializedViews(client, objs, schemaName));
        await this.fetchSafely('enum types', () => this.fetchEnumTypes(client, objs, schemaName));
        await this.fetchSafely('domains', () => this.fetchDomains(client, objs, schemaName));
        await this.fetchSafely('extensions', () => this.fetchExtensions(client, objs, schemaName));
        await this.fetchSafely('policies', () => this.fetchPolicies(client, objs, schemaName));
        await this.fetchSafely('comments', () => this.fetchComments(client, objs, schemaName));
        await this.fetchSafely('rules', () => this.fetchRules(client, objs, schemaName));
        await this.fetchSafely('foreign tables', () => this.fetchForeignTables(client, objs, schemaName));
        await this.fetchSafely('partitions', () => this.fetchPartitions(client, objs, schemaName));
        if (schemaName === null) {
            await this.fetchSafely('schemas', () => this.fetchSchemaObjects(client, objs));
        }
        if (schemaName === null) {
            await this.fetchSafely('tablespaces', () => this.fetchTablespaces(client, objs));
            await this.fetchSafely('roles', () => this.fetchRoles(client, objs));
            await this.fetchSafely('publications', () => this.fetchPublications(client, objs));
            await this.fetchSafely('subscriptions', () => this.fetchSubscriptions(client, objs));
            await this.fetchSafely('aggregates', () => this.fetchAggregates(client, objs));
            await this.fetchSafely('operators', () => this.fetchOperators(client, objs));
            await this.fetchSafely('casts', () => this.fetchCasts(client, objs));
            await this.fetchSafely('FTS configurations', () => this.fetchFTSConfigurations(client, objs));
        }
        return new DatabaseSchema(objs);
    }

    private async fetchSafely(objectType: string, fetcher: () => Promise<void>): Promise<void> {
        try {
            await fetcher();
        } catch (e) {
            console.warn(`Failed to fetch ${objectType}:`, e);
        }
    }

    // --- Tables ---
    private async fetchTables(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const columnsByTable = await this.fetchColumns(client, schemaName);
        const indexesByTable = await this.fetchIndexes(client, schemaName);
        const constraintsByTable = await this.fetchConstraints(client, schemaName);

        const allTables = new Set<string>();
        for (const key of columnsByTable.keys()) { allTables.add(key); }
        for (const key of indexesByTable.keys()) { allTables.add(key); }
        for (const key of constraintsByTable.keys()) { allTables.add(key); }

        for (const key of allTables) {
            const [schema, table] = key.split('|');
            objs.push(objects.createPostgresTable(
                schema,
                table,
                columnsByTable.get(key) ?? [],
                indexesByTable.get(key) ?? [],
                constraintsByTable.get(key) ?? []
            ));
        }
    }

    private async fetchColumns(client: Client, schemaName: string | null): Promise<Map<string, DatabaseObject[]>> {
        const schemaFilter = schemaName ? 'AND table_schema = $1' : '';
        const query = `
            SELECT table_schema, table_name, column_name, data_type, is_nullable, column_default, ordinal_position
            FROM information_schema.columns
            WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
            ORDER BY table_schema, table_name, ordinal_position
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        const map = new Map<string, DatabaseObject[]>();
        for (const row of result.rows) {
            const key = `${row.table_schema}|${row.table_name}`;
            const list = map.get(key) ?? [];
            list.push(objects.createPostgresColumn(
                row.column_name,
                row.data_type,
                row.is_nullable === 'YES',
                row.column_default ?? null,
                parseInt(row.ordinal_position, 10)
            ));
            map.set(key, list);
        }
        return map;
    }

    private async fetchIndexes(client: Client, schemaName: string | null): Promise<Map<string, DatabaseObject[]>> {
        const schemaFilter = schemaName ? 'AND schemaname = $1' : '';
        const query = `
            SELECT schemaname, tablename, indexname, indexdef
            FROM pg_indexes
            WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        const map = new Map<string, DatabaseObject[]>();
        for (const row of result.rows) {
            const key = `${row.schemaname}|${row.tablename}`;
            const list = map.get(key) ?? [];
            list.push(objects.createPostgresIndex(
                row.indexname,
                row.indexdef,
                (row.indexdef as string).toUpperCase().includes('UNIQUE')
            ));
            map.set(key, list);
        }
        return map;
    }

    private async fetchConstraints(client: Client, schemaName: string | null): Promise<Map<string, DatabaseObject[]>> {
        const schemaFilter = schemaName ? 'AND tc.table_schema = $1' : '';
        const query = `
            SELECT tc.table_schema, tc.table_name, tc.constraint_name, tc.constraint_type,
                   string_agg(kcu.column_name, ',' ORDER BY kcu.ordinal_position) AS columns
            FROM information_schema.table_constraints tc
            LEFT JOIN information_schema.key_column_usage kcu
                ON tc.constraint_name = kcu.constraint_name
                AND tc.table_schema = kcu.table_schema
                AND tc.table_name = kcu.table_name
            WHERE tc.table_schema NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
            GROUP BY tc.table_schema, tc.table_name, tc.constraint_name, tc.constraint_type
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        const map = new Map<string, DatabaseObject[]>();
        for (const row of result.rows) {
            const key = `${row.table_schema}|${row.table_name}`;
            const list = map.get(key) ?? [];
            const constraintType = row.constraint_type;
            const columns = row.columns ?? '';
            let definition = constraintType;
            if (constraintType === 'PRIMARY KEY') {
                definition = `PRIMARY KEY (${columns})`;
            } else if (constraintType === 'FOREIGN KEY') {
                definition = `FOREIGN KEY (${columns}) REFERENCES ...`;
            } else if (constraintType === 'UNIQUE') {
                definition = `UNIQUE (${columns})`;
            } else if (constraintType === 'CHECK') {
                definition = 'CHECK (...)';
            }
            list.push(objects.createPostgresConstraint(row.constraint_name, constraintType, definition));
            map.set(key, list);
        }
        return map;
    }

    // --- Views ---
    private async fetchViews(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND table_schema = $1' : '';
        const query = `
            SELECT table_schema, table_name
            FROM information_schema.views
            WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        const views: Array<{ schema: string; name: string }> = [];
        for (const row of result.rows) {
            views.push({ schema: row.table_schema, name: row.table_name });
        }

        const columnsByView = new Map<string, DatabaseObject[]>();
        if (views.length > 0) {
            const placeholders = views.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(',');
            const schemaFilter2 = schemaName ? `AND table_schema = $${views.length * 2 + 1}` : '';
            const colQuery = `
                SELECT table_schema, table_name, column_name, data_type, is_nullable, column_default, ordinal_position
                FROM information_schema.columns
                WHERE (table_schema, table_name) IN (${placeholders}) ${schemaFilter2}
                ORDER BY table_schema, table_name, ordinal_position
            `;
            const colParams: (string | number)[] = [];
            for (const v of views) {
                colParams.push(v.schema, v.name);
            }
            if (schemaName) { colParams.push(schemaName); }
            const colResult = await client.query(colQuery, colParams);
            for (const row of colResult.rows) {
                const key = `${row.table_schema}|${row.table_name}`;
                const list = columnsByView.get(key) ?? [];
                list.push(objects.createPostgresColumn(
                    row.column_name,
                    row.data_type,
                    row.is_nullable === 'YES',
                    row.column_default ?? null,
                    parseInt(row.ordinal_position, 10)
                ));
                columnsByView.set(key, list);
            }
        }

        for (const v of views) {
            objs.push(objects.createPostgresView(v.schema, v.name, columnsByView.get(`${v.schema}|${v.name}`) ?? []));
        }
    }

    // --- Functions ---
    private async fetchFunctions(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema, p.proname AS function_name,
                   pg_get_function_result(p.oid) AS return_type,
                   pg_get_function_arguments(p.oid) AS arguments,
                   l.lanname AS language
            FROM pg_proc p
            JOIN pg_namespace n ON p.pronamespace = n.oid
            JOIN pg_language l ON p.prolang = l.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
            AND p.prokind = 'f'
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            objs.push(objects.createPostgresFunction(row.schema, row.function_name, row.return_type, row.arguments, row.language));
        }
    }

    // --- Procedures ---
    private async fetchProcedures(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema, p.proname AS procedure_name,
                   pg_get_function_arguments(p.oid) AS arguments,
                   l.lanname AS language
            FROM pg_proc p
            JOIN pg_namespace n ON p.pronamespace = n.oid
            JOIN pg_language l ON p.prolang = l.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
            AND p.prokind = 'p'
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            objs.push(objects.createPostgresProcedure(row.schema, row.procedure_name, row.arguments, row.language));
        }
    }

    // --- Sequences ---
    private async fetchSequences(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND sequence_schema = $1' : '';
        const query = `
            SELECT sequence_schema, sequence_name, data_type, start_value, increment
            FROM information_schema.sequences
            WHERE sequence_schema NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            objs.push(objects.createPostgresSequence(
                row.sequence_schema,
                row.sequence_name,
                row.data_type,
                parseInt(row.start_value, 10),
                parseInt(row.increment, 10)
            ));
        }
    }

    // --- Triggers ---
    private async fetchTriggers(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema,
                   t.tgname AS trigger_name,
                   c.relname AS table_name,
                   pg_get_triggerdef(t.oid) AS definition
            FROM pg_trigger t
            JOIN pg_class c ON t.tgrelid = c.oid
            JOIN pg_namespace n ON c.relnamespace = n.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
              AND NOT t.tgisinternal
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            const def = row.definition as string;
            const timing = def.toUpperCase().includes(' BEFORE ') ? 'BEFORE'
                : def.toUpperCase().includes(' AFTER ') ? 'AFTER'
                : def.toUpperCase().includes(' INSTEAD OF ') ? 'INSTEAD OF' : '';
            const event = def.toUpperCase().includes(' INSERT ') ? 'INSERT'
                : def.toUpperCase().includes(' UPDATE ') ? 'UPDATE'
                : def.toUpperCase().includes(' DELETE ') ? 'DELETE'
                : def.toUpperCase().includes(' TRUNCATE ') ? 'TRUNCATE' : '';
            const m = def.match(/EXECUTE\s+(?:FUNCTION|PROCEDURE)\s+(\w+)/i);
            const func = m ? m[1] : '';
            objs.push(objects.createPostgresTrigger(row.schema, row.trigger_name, row.table_name, event, timing, func, def));
        }
    }

    // --- Materialized Views ---
    private async fetchMaterializedViews(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema, c.relname AS matview_name
            FROM pg_class c
            JOIN pg_namespace n ON c.relnamespace = n.oid
            WHERE c.relkind = 'm'
              AND n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        const matViews: Array<{ schema: string; name: string }> = [];
        for (const row of result.rows) {
            matViews.push({ schema: row.schema, name: row.matview_name });
        }

        for (const mv of matViews) {
            const colQuery = `
                SELECT a.attname AS column_name,
                       pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
                       CASE WHEN a.attnotnull THEN 'NO' ELSE 'YES' END AS is_nullable,
                       pg_get_expr(d.adbin, d.adrelid) AS column_default,
                       a.attnum AS ordinal_position
                FROM pg_attribute a
                JOIN pg_class c ON a.attrelid = c.oid
                JOIN pg_namespace n ON c.relnamespace = n.oid
                LEFT JOIN pg_attrdef d ON a.attrelid = d.adrelid AND a.attnum = d.adnum
                WHERE c.relname = $1
                  AND n.nspname = $2
                  AND a.attnum > 0
                  AND NOT a.attisdropped
                ORDER BY a.attnum
            `;
            const colResult = await client.query(colQuery, [mv.name, mv.schema]);
            const columns: DatabaseObject[] = [];
            for (const row of colResult.rows) {
                columns.push(objects.createPostgresColumn(
                    row.column_name,
                    row.data_type,
                    row.is_nullable === 'YES',
                    row.column_default ?? null,
                    parseInt(row.ordinal_position, 10)
                ));
            }
            objs.push(objects.createPostgresMaterializedView(mv.schema, mv.name, columns, null));
        }
    }

    // --- Enum Types ---
    private async fetchEnumTypes(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema, t.typname AS enum_name,
                   array_agg(e.enumlabel ORDER BY e.enumsortorder) AS enum_values
            FROM pg_type t
            JOIN pg_enum e ON t.oid = e.enumtypid
            JOIN pg_namespace n ON t.typnamespace = n.oid
            WHERE t.typtype = 'e'
              AND n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
            GROUP BY n.nspname, t.typname
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            objs.push(objects.createPostgresEnumType(row.schema, row.enum_name, row.enum_values));
        }
    }

    // --- Domains ---
    private async fetchDomains(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS domain_schema,
                   t.typname AS domain_name,
                   pg_catalog.format_type(t.typbasetype, t.typtypmod) AS data_type,
                   NOT t.typnotnull AS is_nullable,
                   pg_get_expr(t.typdefaultbin, t.oid) AS domain_default,
                   (SELECT string_agg(con.conname || ' ' || pg_get_constraintdef(con.oid), '; ' ORDER BY con.conname)
                    FROM pg_constraint con
                    WHERE con.contypid = t.oid AND con.contype = 'c') AS check_constraint
            FROM pg_type t
            JOIN pg_namespace n ON t.typnamespace = n.oid
            WHERE t.typtype = 'd'
              AND n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            objs.push(objects.createPostgresDomain(
                row.domain_schema,
                row.domain_name,
                row.data_type,
                row.is_nullable,
                row.domain_default ?? null,
                row.check_constraint ?? null
            ));
        }
    }

    // --- Extensions ---
    private async fetchExtensions(client: Client, objs: DatabaseObject[], _schemaName: string | null): Promise<void> {
        const query = `
            SELECT e.extname, e.extversion, n.nspname AS extnamespace
            FROM pg_extension e
            JOIN pg_namespace n ON e.extnamespace = n.oid
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresExtension(row.extname, row.extnamespace, row.extversion));
        }
    }

    // --- Policies ---
    private async fetchPolicies(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema, c.relname AS table_name, p.polname AS policy_name,
                   p.polpermissive AS permissive,
                   p.polcmd AS command,
                   COALESCE(array_agg(r.rolname) FILTER (WHERE r.oid IS NOT NULL), ARRAY['public']) AS roles,
                   pg_get_expr(p.polqual, p.polrelid) AS using_expr,
                   pg_get_expr(p.polwithcheck, p.polrelid) AS with_check_expr
            FROM pg_policy p
            JOIN pg_class c ON p.polrelid = c.oid
            JOIN pg_namespace n ON c.relnamespace = n.oid
            LEFT JOIN LATERAL unnest(p.polroles) AS role_oid ON true
            LEFT JOIN pg_roles r ON r.oid = role_oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
            GROUP BY n.nspname, c.relname, p.polname, p.polpermissive, p.polcmd, p.polqual, p.polwithcheck, p.polrelid
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            const commandChar = row.command;
            const command = commandChar === '*' ? 'ALL'
                : commandChar === 'r' ? 'SELECT'
                : commandChar === 'a' ? 'INSERT'
                : commandChar === 'w' ? 'UPDATE'
                : commandChar === 'd' ? 'DELETE'
                : commandChar;
            objs.push(objects.createPostgresPolicy(
                row.schema,
                row.policy_name,
                row.table_name,
                command,
                row.permissive,
                row.roles,
                row.using_expr ?? null,
                row.with_check_expr ?? null
            ));
        }
    }

    // --- Comments ---
    private async fetchComments(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema,
                   c.relname AS object_name,
                   CASE c.relkind
                       WHEN 'r' THEN 'TABLE'
                       WHEN 'v' THEN 'VIEW'
                       WHEN 'm' THEN 'MATERIALIZED_VIEW'
                       WHEN 'i' THEN 'INDEX'
                       WHEN 'S' THEN 'SEQUENCE'
                       WHEN 'f' THEN 'FOREIGN_TABLE'
                       ELSE 'OTHER'
                   END AS object_type,
                   obj_description(c.oid) AS comment
            FROM pg_class c
            JOIN pg_namespace n ON c.relnamespace = n.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
              AND obj_description(c.oid) IS NOT NULL
            UNION ALL
            SELECT n.nspname AS schema,
                   p.proname AS object_name,
                   CASE p.prokind
                       WHEN 'f' THEN 'FUNCTION'
                       WHEN 'p' THEN 'PROCEDURE'
                       ELSE 'ROUTINE'
                   END AS object_type,
                   obj_description(p.oid) AS comment
            FROM pg_proc p
            JOIN pg_namespace n ON p.pronamespace = n.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
              AND obj_description(p.oid) IS NOT NULL
        `;
        const params = schemaName ? [schemaName, schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            objs.push(objects.createPostgresComment(row.object_type, row.schema, row.object_name, row.comment));
        }
    }

    // --- Rules ---
    private async fetchRules(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema,
                   r.rulename AS rule_name,
                   c.relname AS table_name,
                   CASE r.ev_type
                       WHEN '1' THEN 'SELECT'
                       WHEN '2' THEN 'UPDATE'
                       WHEN '3' THEN 'INSERT'
                       WHEN '4' THEN 'DELETE'
                       ELSE r.ev_type::text
                   END AS event,
                   pg_get_ruledef(r.oid) AS definition
            FROM pg_rewrite r
            JOIN pg_class c ON r.ev_class = c.oid
            JOIN pg_namespace n ON c.relnamespace = n.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
              AND r.rulename NOT LIKE '_RETURN'
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            objs.push(objects.createPostgresRule(row.schema, row.rule_name, row.table_name, row.event, row.definition));
        }
    }

    // --- Foreign Tables ---
    private async fetchForeignTables(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND n.nspname = $1' : '';
        const query = `
            SELECT n.nspname AS schema,
                   c.relname AS table_name,
                   s.srvname AS server_name
            FROM pg_class c
            JOIN pg_namespace n ON c.relnamespace = n.oid
            JOIN pg_foreign_table ft ON c.oid = ft.ftrelid
            JOIN pg_foreign_server s ON ft.ftserver = s.oid
            WHERE c.relkind = 'f'
              AND n.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        const foreignTables: Array<{ schema: string; table: string; server: string }> = [];
        for (const row of result.rows) {
            foreignTables.push({ schema: row.schema, table: row.table_name, server: row.server_name });
        }

        for (const ft of foreignTables) {
            const colQuery = `
                SELECT column_name, data_type, is_nullable, column_default, ordinal_position
                FROM information_schema.columns
                WHERE table_schema = $1 AND table_name = $2
                ORDER BY ordinal_position
            `;
            const colResult = await client.query(colQuery, [ft.schema, ft.table]);
            const columns: DatabaseObject[] = [];
            for (const row of colResult.rows) {
                columns.push(objects.createPostgresColumn(
                    row.column_name,
                    row.data_type,
                    row.is_nullable === 'YES',
                    row.column_default ?? null,
                    parseInt(row.ordinal_position, 10)
                ));
            }
            objs.push(objects.createPostgresForeignTable(ft.schema, ft.table, columns, ft.server, null));
        }
    }

    // --- Partitions ---
    private async fetchPartitions(client: Client, objs: DatabaseObject[], schemaName: string | null): Promise<void> {
        const schemaFilter = schemaName ? 'AND pn.nspname = $1' : '';
        const query = `
            SELECT pn.nspname AS schema,
                   c.relname AS partition_name,
                   pn2.nspname || '.' || p.relname AS parent_table,
                   pg_get_partkeydef(p.oid) AS partition_key,
                   pg_get_expr(c.relpartbound, c.oid) AS partition_bound
            FROM pg_class c
            JOIN pg_namespace pn ON c.relnamespace = pn.oid
            JOIN pg_inherits i ON c.oid = i.inhrelid
            JOIN pg_class p ON i.inhparent = p.oid
            JOIN pg_namespace pn2 ON p.relnamespace = pn2.oid
            WHERE c.relkind = 'r'
              AND pn.nspname NOT IN ('pg_catalog', 'information_schema') ${schemaFilter}
        `;
        const params = schemaName ? [schemaName] : [];
        const result = await client.query(query, params);
        for (const row of result.rows) {
            objs.push(objects.createPostgresPartition(
                row.schema,
                row.partition_name,
                row.parent_table,
                row.partition_key ?? '',
                row.partition_bound ?? ''
            ));
        }
    }

    // --- Schema Objects ---
    private async fetchSchemaObjects(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT n.nspname AS schema_name,
                   pg_catalog.pg_get_userbyid(n.nspowner) AS owner
            FROM pg_namespace n
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
              AND n.nspname NOT LIKE 'pg_temp_%'
              AND n.nspname NOT LIKE 'pg_toast_temp_%'
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresSchemaObject(row.schema_name, row.owner));
        }
    }

    // --- Tablespaces ---
    private async fetchTablespaces(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT spcname AS tablespace_name,
                   pg_tablespace_location(oid) AS location
            FROM pg_tablespace
            WHERE spcname NOT LIKE 'pg_%'
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresTablespace(row.tablespace_name, row.location ?? '', null));
        }
    }

    // --- Roles ---
    private async fetchRoles(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT rolname AS role_name,
                   rolsuper AS is_superuser,
                   rolcreatedb AS can_create_db,
                   rolcreaterole AS can_create_role,
                   rolcanlogin AS can_login,
                   rolvaliduntil::text AS valid_until
            FROM pg_roles
            WHERE rolname NOT LIKE 'pg_%'
              AND rolname != 'postgres'
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresRole(
                row.role_name,
                row.is_superuser,
                row.can_create_db,
                row.can_create_role,
                row.can_login,
                row.valid_until ?? null
            ));
        }
    }

    // --- Publications ---
    private async fetchPublications(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT p.pubname AS publication_name,
                   p.puballtables AS for_all_tables,
                   ARRAY[
                       CASE WHEN p.pubinsert THEN 'insert' END,
                       CASE WHEN p.pubupdate THEN 'update' END,
                       CASE WHEN p.pubdelete THEN 'delete' END,
                       CASE WHEN p.pubtruncate THEN 'truncate' END
                   ] AS publish_ops,
                   COALESCE(
                       ARRAY_AGG(
                           CASE WHEN pr.prrelid IS NOT NULL
                           THEN pn.nspname || '.' || pc.relname
                           END
                       ) FILTER (WHERE pr.prrelid IS NOT NULL),
                       ARRAY[]::text[]
                   ) AS tables
            FROM pg_publication p
            LEFT JOIN pg_publication_rel pr ON p.oid = pr.prpubid
            LEFT JOIN pg_class pc ON pr.prrelid = pc.oid
            LEFT JOIN pg_namespace pn ON pc.relnamespace = pn.oid
            GROUP BY p.pubname, p.puballtables, p.pubinsert, p.pubupdate, p.pubdelete, p.pubtruncate
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            const publishOps: string[] = (row.publish_ops as string[]).filter((x: string | null) => !!x);
            objs.push(objects.createPostgresPublication(
                row.publication_name,
                row.tables,
                row.for_all_tables,
                publishOps
            ));
        }
    }

    // --- Subscriptions ---
    private async fetchSubscriptions(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT subname AS subscription_name,
                   subconninfo AS connection_info,
                   subpublications AS publication_names,
                   subenabled AS enabled
            FROM pg_subscription
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresSubscription(
                row.subscription_name,
                row.connection_info,
                row.publication_names,
                row.enabled
            ));
        }
    }

    // --- Aggregates ---
    private async fetchAggregates(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT n.nspname AS schema,
                   p.proname AS aggregate_name,
                   pg_get_function_arguments(p.oid) AS argument_types,
                   t.typname AS state_type,
                   sf.proname AS sfunc,
                   ff.proname AS finalfunc,
                   a.agginitval AS initcond
            FROM pg_aggregate a
            JOIN pg_proc p ON a.aggfnoid = p.oid
            JOIN pg_namespace n ON p.pronamespace = n.oid
            JOIN pg_type t ON a.aggtranstype = t.oid
            JOIN pg_proc sf ON a.aggtransfn = sf.oid
            LEFT JOIN pg_proc ff ON a.aggfinalfn = ff.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresAggregate(
                row.schema,
                row.aggregate_name,
                row.argument_types ?? '',
                row.state_type,
                row.sfunc,
                row.finalfunc ?? null,
                row.initcond ?? null
            ));
        }
    }

    // --- Operators ---
    private async fetchOperators(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT n.nspname AS schema,
                   o.oprname AS operator_name,
                   lt.typname AS left_type,
                   rt.typname AS right_type,
                   p.proname AS function_name,
                   com.oprname AS commutator,
                   neg.oprname AS negator
            FROM pg_operator o
            JOIN pg_namespace n ON o.oprnamespace = n.oid
            LEFT JOIN pg_type lt ON o.oprleft = lt.oid
            LEFT JOIN pg_type rt ON o.oprright = rt.oid
            JOIN pg_proc p ON o.oprcode = p.oid
            LEFT JOIN pg_operator com ON o.oprcom = com.oid
            LEFT JOIN pg_operator neg ON o.oprnegate = neg.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresOperator(
                row.schema,
                row.operator_name,
                row.left_type ?? null,
                row.right_type ?? null,
                row.function_name,
                row.commutator ?? null,
                row.negator ?? null
            ));
        }
    }

    // --- Casts ---
    private async fetchCasts(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT st.typname AS source_type,
                   tt.typname AS target_type,
                   p.proname AS function_name,
                   CASE c.castcontext
                       WHEN 'e' THEN 'EXPLICIT'
                       WHEN 'a' THEN 'ASSIGNMENT'
                       WHEN 'i' THEN 'IMPLICIT'
                   END AS context
            FROM pg_cast c
            JOIN pg_type st ON c.castsource = st.oid
            JOIN pg_type tt ON c.casttarget = tt.oid
            LEFT JOIN pg_proc p ON c.castfunc = p.oid
            WHERE st.typnamespace NOT IN (SELECT oid FROM pg_namespace WHERE nspname IN ('pg_catalog', 'information_schema'))
               OR tt.typnamespace NOT IN (SELECT oid FROM pg_namespace WHERE nspname IN ('pg_catalog', 'information_schema'))
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresCast(
                row.source_type,
                row.target_type,
                row.function_name ?? null,
                row.context
            ));
        }
    }

    // --- FTS Configurations ---
    private async fetchFTSConfigurations(client: Client, objs: DatabaseObject[]): Promise<void> {
        const query = `
            SELECT n.nspname AS schema,
                   c.cfgname AS config_name,
                   p.prsname AS parser
            FROM pg_ts_config c
            JOIN pg_namespace n ON c.cfgnamespace = n.oid
            JOIN pg_ts_parser p ON c.cfgparser = p.oid
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
        `;
        const result = await client.query(query);
        for (const row of result.rows) {
            objs.push(objects.createPostgresFTSConfiguration(row.schema, row.config_name, row.parser, {}));
        }
    }
}
