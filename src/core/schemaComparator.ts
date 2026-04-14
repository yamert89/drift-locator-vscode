import { DatabaseObject, DatabaseSchema, SchemaDiff } from './types';

function deepEqualObjects(a: DatabaseObject, b: DatabaseObject): boolean {
    if (a.type !== b.type) { return false; }
    if (a.name !== b.name) { return false; }
    if ((a.objectName ?? a.name) !== (b.objectName ?? b.name)) { return false; }

    const aChildren = a.children ?? [];
    const bChildren = b.children ?? [];
    if (aChildren.length !== bChildren.length) { return false; }

    for (let i = 0; i < aChildren.length; i++) {
        if (!deepEqualObjects(aChildren[i], bChildren[i])) {
            return false;
        }
    }

    // Compare any extra enumerable own properties (for concrete subtypes)
    const aKeys = Object.keys(a).filter(k => !['name', 'type', 'children', 'objectName'].includes(k));
    const bKeys = Object.keys(b).filter(k => !['name', 'type', 'children', 'objectName'].includes(k));
    if (aKeys.length !== bKeys.length) { return false; }

    for (const key of aKeys) {
        if ((a as any)[key] !== (b as any)[key]) {
            return false;
        }
    }

    return true;
}

export function compareSchemas(source: DatabaseSchema, target: DatabaseSchema): SchemaDiff {
    const sourceMap = new Map<string, DatabaseObject>();
    for (const obj of source.objects) {
        sourceMap.set(obj.name, obj);
    }

    const targetMap = new Map<string, DatabaseObject>();
    for (const obj of target.objects) {
        targetMap.set(obj.name, obj);
    }

    const added: DatabaseObject[] = [];
    for (const obj of target.objects) {
        if (!sourceMap.has(obj.name)) {
            added.push(obj);
        }
    }

    const removed: DatabaseObject[] = [];
    for (const obj of source.objects) {
        if (!targetMap.has(obj.name)) {
            removed.push(obj);
        }
    }

    const modified: [DatabaseObject, DatabaseObject][] = [];
    for (const [name, sourceObj] of sourceMap) {
        const targetObj = targetMap.get(name);
        if (targetObj && !deepEqualObjects(sourceObj, targetObj)) {
            modified.push([sourceObj, targetObj]);
        }
    }

    return new SchemaDiff(added, removed, modified);
}
