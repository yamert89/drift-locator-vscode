export interface DatabaseObject {
  readonly name: string;
  readonly type: string;
  readonly children?: DatabaseObject[];
  readonly objectName?: string;
}

export enum DatabaseType {
  PostgreSQL = 'postgresql',
  MySQL = 'mysql',
  SQLite = 'sqlite',
}

export const DATABASE_TYPES = Object.values(DatabaseType);

export class DatabaseSchema {
  constructor(public readonly objects: DatabaseObject[]) {}
}

export class SchemaDiff {
  constructor(
    public readonly added: DatabaseObject[],
    public readonly removed: DatabaseObject[],
    public readonly modified: [DatabaseObject, DatabaseObject][]
  ) {}
}

export interface DbConnection {
  id: string;
  name: string;
  host: string;
  port: number;
  database: string;
  schema: string | null;
  username: string;
  filePath: string;
  password?: string;
  savePassword: boolean;
  isValid: boolean;
  dbType: DatabaseType;
}

export interface Defaults {
  host: string;
  port: number;
  database: string;
  schema: string | null;
  username: string;
  filePath: string;
}
