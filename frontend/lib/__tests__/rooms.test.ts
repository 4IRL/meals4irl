import { describe, expect, it } from 'vitest';

import { buildRoomOptions, getRoomPath } from '../rooms';
import { Room } from '../../types/MealPlanTypes';

// Kitchen (1)
// ├── Freezer (2)
// │   └── Top Shelf (4)
// └── Spice Rack (3)
// Garage (5)
const tree: Room[] = [
    { id: 1, name: 'Kitchen', parent_id: null },
    { id: 2, name: 'Freezer', parent_id: 1 },
    { id: 3, name: 'Spice Rack', parent_id: 1 },
    { id: 4, name: 'Top Shelf', parent_id: 2 },
    { id: 5, name: 'Garage', parent_id: null }
];

describe('buildRoomOptions', () => {
    it('flattens the tree depth-first with depths', () => {
        expect(buildRoomOptions(tree)).toEqual([
            { id: 1, name: 'Kitchen', depth: 0 },
            { id: 2, name: 'Freezer', depth: 1 },
            { id: 4, name: 'Top Shelf', depth: 2 },
            { id: 3, name: 'Spice Rack', depth: 1 },
            { id: 5, name: 'Garage', depth: 0 }
        ]);
    });

    it('returns an empty list for no rooms', () => {
        expect(buildRoomOptions([])).toEqual([]);
    });

    it('treats an undefined parent_id as top-level', () => {
        expect(buildRoomOptions([{ id: 9, name: 'Loose' }])).toEqual([
            { id: 9, name: 'Loose', depth: 0 }
        ]);
    });

    it('skips rooms trapped in a cycle instead of hanging', () => {
        const cyclic: Room[] = [
            { id: 1, name: 'A', parent_id: 2 },
            { id: 2, name: 'B', parent_id: 1 },
            { id: 3, name: 'Sane', parent_id: null }
        ];
        expect(buildRoomOptions(cyclic)).toEqual([{ id: 3, name: 'Sane', depth: 0 }]);
    });

    it('skips rooms whose parent is missing from the list', () => {
        const orphaned: Room[] = [
            { id: 1, name: 'Root', parent_id: null },
            { id: 2, name: 'Orphan', parent_id: 99 }
        ];
        expect(buildRoomOptions(orphaned)).toEqual([{ id: 1, name: 'Root', depth: 0 }]);
    });
});

describe('getRoomPath', () => {
    it('joins ancestor names root-first with ›', () => {
        expect(getRoomPath(tree, 4)).toBe('Kitchen › Freezer › Top Shelf');
        expect(getRoomPath(tree, 2)).toBe('Kitchen › Freezer');
    });

    it('returns just the name for a top-level room', () => {
        expect(getRoomPath(tree, 5)).toBe('Garage');
    });

    it('returns null for a null/undefined room id', () => {
        expect(getRoomPath(tree, null)).toBeNull();
        expect(getRoomPath(tree, undefined)).toBeNull();
    });

    it('returns null for an unknown room id', () => {
        expect(getRoomPath(tree, 99)).toBeNull();
    });

    it('truncates the path at a missing parent', () => {
        const orphaned: Room[] = [{ id: 2, name: 'Orphan', parent_id: 99 }];
        expect(getRoomPath(orphaned, 2)).toBe('Orphan');
    });

    it('breaks out of a parent cycle instead of hanging', () => {
        const cyclic: Room[] = [
            { id: 1, name: 'A', parent_id: 2 },
            { id: 2, name: 'B', parent_id: 1 }
        ];
        expect(getRoomPath(cyclic, 1)).toBe('B › A');
    });
});
