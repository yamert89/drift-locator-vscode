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
        if (!deepEqual((a as any)[key], (b as any)[key])) {
            return false;
        }
    }

    return true;
}

function deepEqual(x: any, y: any): boolean {
    if (x === y) return true;
    if (typeof x !== typeof y) return false;
    if (x === null || y === null) return x === y;
    if (typeof x === 'object') {
        if (Array.isArray(x) && Array.isArray(y)) {
            if (x.length !== y.length) return false;
            for (let i = 0; i < x.length; i++) {
                if (!deepEqual(x[i], y[i])) return false;
            }
            return true;
        }
        // Compare plain objects
        const xKeys = Object.keys(x);
        const yKeys = Object.keys(y);
        if (xKeys.length !== yKeys.length) return false;
        for (const key of xKeys) {
            if (!deepEqual(x[key], y[key])) return false;
        }
        return true;
    }
    // For primitive types (number, string, boolean, undefined)
    return x === y;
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
