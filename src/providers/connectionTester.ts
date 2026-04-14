import { DbConnection } from '../core/types';

export interface ConnectionTester {
    testConnection(connection: DbConnection): Promise<boolean>;
}
