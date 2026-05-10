export interface DatabaseObject {
  readonly name: string;
  readonly type: string;
  readonly children?: DatabaseObject[];
  readonly objectName?: string;
}

export const DATABASE_TYPES = ['postgresql', 'mysql', 'sqlite'] as const;

export type DatabaseType = (typeof DATABASE_TYPES)[number];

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
