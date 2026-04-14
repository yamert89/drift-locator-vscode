import { DbConnection, DatabaseSchema } from '../core/types';

export interface SchemaProvider {
    fetchSchema(connection: DbConnection): Promise<DatabaseSchema>;
}
