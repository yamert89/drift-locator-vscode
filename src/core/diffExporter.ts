import * as fs from 'fs';
import * as path from 'path';
import { DatabaseObject, DatabaseSchema, SchemaDiff } from './types';

function appendSchemaObject(sb: string[], obj: DatabaseObject, indent: number): void {
    const indentStr = '  '.repeat(indent);
    sb.push(`${indentStr}[${obj.type}] ${obj.objectName ?? obj.name}`);
    const sortedChildren = (obj.children ?? []).slice().sort((a, b) => (a.objectName ?? a.name).localeCompare(b.objectName ?? b.name));
    for (const child of sortedChildren) {
        appendSchemaObject(sb, child, indent + 1);
    }
}

export function schemaToText(schema: DatabaseSchema, schemaName?: string): string {
    const sb: string[] = [];
    sb.push('=== Database Schema ===');
    if (schemaName) {
        sb.push(`Schema: ${schemaName}`);
    }
    sb.push(`Total objects: ${schema.objects.length}`);
    sb.push('');

    const sortedObjects = schema.objects.slice().sort((a, b) => {
        const typeCmp = a.type.localeCompare(b.type);
        if (typeCmp !== 0) { return typeCmp; }
        return (a.objectName ?? a.name).localeCompare(b.objectName ?? b.name);
    });

    for (const obj of sortedObjects) {
        appendSchemaObject(sb, obj, 0);
        sb.push('');
    }

    return sb.join('\n');
}

function appendObject(sb: string[], obj: DatabaseObject, indent: number): void {
    const indentStr = ' '.repeat(indent);
    sb.push(`${indentStr}- ${obj.type}: ${obj.objectName ?? obj.name}`);
    for (const child of (obj.children ?? [])) {
        appendObject(sb, child, indent + 2);
    }
}

function appendObjectDetails(sb: string[], obj: DatabaseObject, indent: number): void {
    const indentStr = ' '.repeat(indent);
    sb.push(`${indentStr}type: ${obj.type}`);
    sb.push(`${indentStr}name: ${obj.objectName ?? obj.name}`);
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

export async function exportSchemaToFile(schema: DatabaseSchema, outputPath: string, schemaName?: string): Promise<void> {
    const text = schemaToText(schema, schemaName);
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.promises.writeFile(outputPath, text, 'utf-8');
}

export async function exportDiffToFile(diff: SchemaDiff, outputPath: string): Promise<void> {
    const text = diffToText(diff);
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.promises.writeFile(outputPath, text, 'utf-8');
}
