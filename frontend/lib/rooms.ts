import { Room } from '../types/MealPlanTypes';

// Pure, cycle-guarded room-hierarchy helpers, ported from barcode-scanner's
// useRooms.js (feature/barcode-persistence, lines 4-39). The backend stores
// rooms as a flat list with a self-referential parent_id; clients resolve the
// tree here (the Room model deliberately has no ORM self-relationship).

export interface RoomOption {
    id: number;
    name: string;
    depth: number;
}

// Depth-first flattening of the room tree for indented <select> options and
// hierarchy-ordered lists. Rooms whose parent chain never reaches a top-level
// room (orphans, or cycles in stale client data — the backend rejects cycles
// on write) are skipped rather than hanging the traversal, matching the
// source's visited-set guard.
export const buildRoomOptions = (rooms: Room[]): RoomOption[] => {
    const childrenByParent = new Map<number | null, Room[]>();
    rooms.forEach(room => {
        const parentId = room.parent_id ?? null;
        const siblings = childrenByParent.get(parentId);
        if (siblings) siblings.push(room);
        else childrenByParent.set(parentId, [room]);
    });

    const result: RoomOption[] = [];
    const visited = new Set<number>();
    const traverse = (parentId: number | null, depth: number): void => {
        (childrenByParent.get(parentId) ?? []).forEach(room => {
            if (visited.has(room.id)) return;
            visited.add(room.id);
            result.push({ id: room.id, name: room.name, depth });
            traverse(room.id, depth + 1);
        });
    };
    traverse(null, 0);
    return result;
};

// Hierarchical display label, e.g. "Kitchen › Freezer". Returns null for a
// null/undefined or unknown room id. A cycle in stale data breaks the walk at
// the repeated room instead of looping forever (visited-set guard from the
// source), and a missing parent simply truncates the path.
export const getRoomPath = (rooms: Room[], roomId: number | null | undefined): string | null => {
    if (roomId == null) return null;
    const roomsById = new Map<number, Room>(rooms.map(room => [room.id, room]));
    const path: string[] = [];
    const visited = new Set<number>();
    let current = roomsById.get(roomId);
    while (current) {
        if (visited.has(current.id)) break;
        visited.add(current.id);
        path.unshift(current.name);
        current = current.parent_id != null ? roomsById.get(current.parent_id) : undefined;
    }
    return path.length > 0 ? path.join(' › ') : null;
};
