import { DatabaseSchema, DatabaseObject } from './types';
import { compareSchemas } from './schemaComparator';

function makeObj(name: string, type: string, children?: DatabaseObject[]): DatabaseObject {
    return { name, type, children, objectName: name };
}

describe('compareSchemas', () => {
    it('returns empty diff for identical schemas', () => {
        const schema = new DatabaseSchema([makeObj('t1', 'TABLE')]);
        const diff = compareSchemas(schema, schema);
        expect(diff.added).toHaveLength(0);
        expect(diff.removed).toHaveLength(0);
        expect(diff.modified).toHaveLength(0);
    });

    it('detects added objects', () => {
        const source = new DatabaseSchema([makeObj('t1', 'TABLE')]);
        const target = new DatabaseSchema([makeObj('t1', 'TABLE'), makeObj('t2', 'TABLE')]);
        const diff = compareSchemas(source, target);
        expect(diff.added).toHaveLength(1);
        expect(diff.added[0].name).toBe('t2');
        expect(diff.removed).toHaveLength(0);
        expect(diff.modified).toHaveLength(0);
    });

    it('detects removed objects', () => {
        const source = new DatabaseSchema([makeObj('t1', 'TABLE'), makeObj('t2', 'TABLE')]);
        const target = new DatabaseSchema([makeObj('t1', 'TABLE')]);
        const diff = compareSchemas(source, target);
        expect(diff.added).toHaveLength(0);
        expect(diff.removed).toHaveLength(1);
        expect(diff.removed[0].name).toBe('t2');
        expect(diff.modified).toHaveLength(0);
    });

    it('detects modified objects by children', () => {
        const source = new DatabaseSchema([
            { name: 't1', type: 'TABLE', children: [makeObj('id', 'COLUMN')] },
        ]);
        const target = new DatabaseSchema([
            { name: 't1', type: 'TABLE', children: [makeObj('id', 'COLUMN'), makeObj('name', 'COLUMN')] },
        ]);
        const diff = compareSchemas(source, target);
        expect(diff.added).toHaveLength(0);
        expect(diff.removed).toHaveLength(0);
        expect(diff.modified).toHaveLength(1);
        expect(diff.modified[0][0].name).toBe('t1');
        expect(diff.modified[0][1].name).toBe('t1');
    });

    it('detects modified objects by extra properties', () => {
        const source = new DatabaseSchema([{ name: 'f1', type: 'FUNCTION', returnType: 'int' } as DatabaseObject]);
        const target = new DatabaseSchema([{ name: 'f1', type: 'FUNCTION', returnType: 'text' } as DatabaseObject]);
        const diff = compareSchemas(source, target);
        expect(diff.modified).toHaveLength(1);
    });
});
