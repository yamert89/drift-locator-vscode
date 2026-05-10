import * as fs from 'fs';
import * as path from 'path';
import { DatabaseObject, DatabaseSchema, SchemaDiff } from './types';

export interface SchemaReportMetadata {
  connectionName: string;
  endpoint: string;
  scope?: string;
}

function displayName(obj: DatabaseObject): string {
  return obj.objectName ?? obj.name ?? '(unnamed)';
}

function sortName(obj: DatabaseObject): string {
  return obj.objectName ?? obj.name ?? '';
}

function sortType(obj: DatabaseObject): string {
  return obj.type ?? '';
}

function appendSchemaObject(sb: string[], obj: DatabaseObject, indent: number): void {
  const indentStr = '  '.repeat(indent);
  sb.push(`${indentStr}[${sortType(obj)}] ${displayName(obj)}`);
  const sortedChildren = (obj.children ?? [])
    .slice()
    .sort((a, b) => sortName(a).localeCompare(sortName(b)));
  for (const child of sortedChildren) {
    appendSchemaObject(sb, child, indent + 1);
  }
}

export function schemaToText(schema: DatabaseSchema, metadata?: SchemaReportMetadata): string {
  const sb: string[] = [];
  sb.push('=== Database Schema ===');
  if (metadata) {
    sb.push(`Connection: ${metadata.connectionName}`);
    sb.push(`Endpoint: ${metadata.endpoint}`);
    if (metadata.scope) {
      sb.push(`Schema: ${metadata.scope}`);
    }
  }
  const visibleObjects = schema.objects.filter((obj) => obj.type !== 'SCHEMA');
  sb.push(`Total objects: ${visibleObjects.length}`);
  sb.push('');

  const sortedObjects = visibleObjects.slice().sort((a, b) => {
    const typeCmp = sortType(a).localeCompare(sortType(b));
    if (typeCmp !== 0) {
      return typeCmp;
    }
    return sortName(a).localeCompare(sortName(b));
  });

  for (const obj of sortedObjects) {
    appendSchemaObject(sb, obj, 0);
    sb.push('');
  }

  return sb.join('\n');
}

function appendObject(sb: string[], obj: DatabaseObject, indent: number): void {
  const indentStr = ' '.repeat(indent);
  sb.push(`${indentStr}- ${sortType(obj)}: ${displayName(obj)}`);
  for (const child of obj.children ?? []) {
    appendObject(sb, child, indent + 2);
  }
}

function appendObjectDetails(sb: string[], obj: DatabaseObject, indent: number): void {
  const indentStr = ' '.repeat(indent);
  sb.push(`${indentStr}type: ${sortType(obj)}`);
  sb.push(`${indentStr}name: ${displayName(obj)}`);
  const children = obj.children ?? [];
  if (children.length > 0) {
    sb.push(`${indentStr}children:`);
    for (const child of children) {
      appendObjectDetails(sb, child, indent + 2);
    }
  }
}

export function diffToText(diff: SchemaDiff): string {
  const sb: string[] = [];
  sb.push('=== Added Objects ===');
  if (diff.added.length === 0) {
    sb.push('(none)');
  } else {
    for (const obj of diff.added) {
      appendObject(sb, obj, 0);
    }
  }
  sb.push('');

  sb.push('=== Removed Objects ===');
  if (diff.removed.length === 0) {
    sb.push('(none)');
  } else {
    for (const obj of diff.removed) {
      appendObject(sb, obj, 0);
    }
  }
  sb.push('');

  sb.push('=== Modified Objects ===');
  if (diff.modified.length === 0) {
    sb.push('(none)');
  } else {
    for (const [oldObj, newObj] of diff.modified) {
      sb.push(`Object: ${oldObj.name} (${oldObj.type})`);
      sb.push('  --- Old version ---');
      appendObjectDetails(sb, oldObj, 2);
      sb.push('  --- New version ---');
      appendObjectDetails(sb, newObj, 2);
      sb.push('');
    }
  }

  return sb.join('\n');
}

export async function exportSchemaToFile(
  schema: DatabaseSchema,
  outputPath: string,
  metadata?: SchemaReportMetadata
): Promise<void> {
  const text = schemaToText(schema, metadata);
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.promises.writeFile(outputPath, text, 'utf-8');
}

export async function exportDiffToFile(diff: SchemaDiff, outputPath: string): Promise<void> {
  const text = diffToText(diff);
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.promises.writeFile(outputPath, text, 'utf-8');
}
