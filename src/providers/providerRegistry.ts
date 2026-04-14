import { SchemaProvider } from './schemaProvider';
import { ConnectionTester } from './connectionTester';
import { DatabaseMeta } from './databaseMeta';

export interface ProviderBundle {
    schemaProvider: SchemaProvider;
    connectionTester: ConnectionTester;
    meta: DatabaseMeta;
}

const registry = new Map<string, ProviderBundle>();

export function registerProvider(dbType: string, bundle: ProviderBundle): void {
    registry.set(dbType, bundle);
}

export function getProvider(dbType: string): ProviderBundle | undefined {
    return registry.get(dbType);
}

export function supportedDbTypes(): string[] {
    return Array.from(registry.keys());
}
