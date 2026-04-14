import { DatabaseMeta } from '../../providers/databaseMeta';
import { Defaults } from '../../core/types';

export class PgMeta implements DatabaseMeta {
    getDefaults(): Defaults {
        return {
            host: 'localhost',
            port: 5432,
            database: 'postgres',
            schema: 'public',
            username: 'postgres',
        };
    }
}
