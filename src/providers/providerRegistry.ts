import { SchemaProvider } from './schemaProvider';
import { ConnectionTester } from './connectionTester';
import { DatabaseMeta } from './databaseMeta';
import { DatabaseType } from '../core/types';

export interface ProviderBundle {
  schemaProvider: SchemaProvider;
  connectionTester: ConnectionTester;
  meta: DatabaseMeta;
}

const registry = new Map<DatabaseType, ProviderBundle>();

export function registerProvider(dbType: DatabaseType, bundle: ProviderBundle): void {
  registry.set(dbType, bundle);
}

export function getProvider(dbType: DatabaseType): ProviderBundle | undefined {
  return registry.get(dbType);
}

export function supportedDbTypes(): DatabaseType[] {
  return Array.from(registry.keys());
}
