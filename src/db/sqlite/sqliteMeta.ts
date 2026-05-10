import { Defaults } from '../../core/types';
import { DatabaseMeta } from '../../providers/databaseMeta';

export class SqliteMeta implements DatabaseMeta {
  getDefaults(): Defaults {
    return {
      host: '',
      port: 0,
      database: '',
      schema: null,
      username: '',
      filePath: '',
    };
  }
}
