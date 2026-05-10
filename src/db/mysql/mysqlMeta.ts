import { Defaults } from '../../core/types';
import { DatabaseMeta } from '../../providers/databaseMeta';

export class MysqlMeta implements DatabaseMeta {
  getDefaults(): Defaults {
    return {
      host: 'localhost',
      port: 3306,
      database: 'mysql',
      schema: null,
      username: 'root',
      filePath: '',
    };
  }
}
