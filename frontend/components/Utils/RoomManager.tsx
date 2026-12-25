import { useEffect, useState } from 'react';
import { Check, Edit, Plus, X } from 'lucide-react';

import { PantryItem, Room } from '@/types/MealPlanTypes';
import { roomsAPI } from '@/api/roomsAPI';
import { pantryAPI } from '@/api/pantryAPI';
import { buildRoomOptions } from '@/lib/rooms';

// Rooms section for the Utilities tab: create (with hierarchy picker), inline
// rename, and delete-with-confirm. Ported from barcode-scanner's RoomManager
// (feature/barcode-persistence), restyled to the meals4irl Tailwind dark theme
// and re-expressed over roomsAPI. Deleting a room unassigns its pantry items
// (room_id → null) and reparents child rooms server-side, so deletes refetch.

const byName = (roomA: Room, roomB: Room): number => roomA.name.localeCompare(roomB.name);

const RoomManager = () => {
    const [rooms, setRooms] = useState<Room[]>([]);
    const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
    const [newRoomName, setNewRoomName] = useState<string>('');
    const [newRoomParentId, setNewRoomParentId] = useState<string>('');
    const [renamingId, setRenamingId] = useState<number | null>(null);
    const [renameValue, setRenameValue] = useState<string>('');
    const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
    const [saving, setSaving] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [itemsWarning, setItemsWarning] = useState<string | null>(null);

    const fetchRooms = async () => {
        // Pantry items feed the per-room counts and the delete warning; their
        // failure is non-fatal (counts may show stale or zero values on refetch).
        const [roomsResult, itemsResult] = await Promise.allSettled([
            roomsAPI.getRooms(),
            pantryAPI.getPantryItems()
        ]);
        if (roomsResult.status === 'fulfilled') {
            setRooms([...roomsResult.value].sort(byName));
            setError(null);
        } else {
            const reason = roomsResult.reason instanceof Error ? roomsResult.reason.message : String(roomsResult.reason);
            console.error('Failed to load rooms:', reason);
            setError('Failed to load rooms');
        }
        if (itemsResult.status === 'fulfilled') {
            setPantryItems(itemsResult.value);
            setItemsWarning(null);
        } else {
            // Log the rejection reason so the failure is discoverable; surface
            // a non-blocking warning so the delete-confirm warning doesn't
            // silently disappear when item counts fail to load.
            const reason = itemsResult.reason instanceof Error ? itemsResult.reason.message : String(itemsResult.reason);
            console.error('Failed to load pantry items:', reason);
            setItemsWarning('Item counts may be inaccurate (failed to load)');
        }
    };

    useEffect(() => {
        void fetchRooms();
    }, []);

    // Default fetch returns listed rows only, so counts match what the pantry
    // table shows (archived rows are unassigned on delete too, server-side).
    const itemCountFor = (roomId: number): number =>
        pantryItems.filter(item => item.room_id === roomId).length;

    const handleCreate = async () => {
        if (!newRoomName.trim() || saving) return;
        setSaving(true);
        setError(null);
        try {
            const created = await roomsAPI.createRoom({
                name: newRoomName.trim(),
                parent_id: newRoomParentId === '' ? null : Number(newRoomParentId)
            });
            setRooms(previous => [...previous, created].sort(byName));
            setNewRoomName('');
            setNewRoomParentId('');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create room');
        } finally {
            setSaving(false);
        }
    };

    const handleRenameStart = (room: Room) => {
        setRenamingId(room.id);
        setRenameValue(room.name);
        setConfirmDeleteId(null);
    };

    const handleRenameSubmit = async (roomId: number) => {
        if (!renameValue.trim() || saving) return;
        setSaving(true);
        setError(null);
        try {
            const updated = await roomsAPI.updateRoom(roomId, { name: renameValue.trim() });
            setRooms(previous =>
                previous.map(room => (room.id === roomId ? updated : room)).sort(byName)
            );
            setRenamingId(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to rename room');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteRequest = (roomId: number) => {
        setConfirmDeleteId(roomId);
        setRenamingId(null);
    };

    const handleDeleteConfirm = async (roomId: number) => {
        if (saving) return;
        setSaving(true);
        setError(null);
        try {
            await roomsAPI.deleteRoom(roomId);
            // Children were reparented and items unassigned server-side —
            // refetch instead of patching local state.
            await fetchRooms();
            setConfirmDeleteId(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to delete room');
        } finally {
            setSaving(false);
        }
    };

    // buildRoomOptions skips rooms whose parent chain never resolves (orphans,
    // or cycles in stale data). Append those as depth-0 entries — `rooms` is
    // already name-sorted — so every room stays renamable/deletable and the
    // list length matches the "N rooms" count.
    const hierarchyOptions = buildRoomOptions(rooms);
    const reachableIds = new Set(hierarchyOptions.map(option => option.id));
    const listRows = [
        ...hierarchyOptions,
        ...rooms
            .filter(room => !reachableIds.has(room.id))
            .map(room => ({ id: room.id, name: room.name, depth: 0 }))
    ];

    return (
        <>
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold">Rooms</h2>
                <span className="text-gray-400 text-sm">
                    {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}
                </span>
            </div>

            <div className="bg-gray-800 rounded-lg p-4 mb-4">
                {/* Create row with hierarchy picker */}
                <div className="flex flex-wrap gap-2 pb-4 border-b border-gray-700">
                    <input
                        type="text"
                        aria-label="New room name"
                        className="flex-1 min-w-40 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white placeholder-gray-400"
                        placeholder="New room name…"
                        value={newRoomName}
                        onChange={event => setNewRoomName(event.target.value)}
                        onKeyDown={event => event.key === 'Enter' && void handleCreate()}
                    />
                    <select
                        aria-label="Parent room"
                        className="max-w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        value={newRoomParentId}
                        onChange={event => setNewRoomParentId(event.target.value)}
                    >
                        <option value="">Top-level room</option>
                        {hierarchyOptions.map(option => (
                            <option key={option.id} value={option.id}>
                                {'  '.repeat(option.depth)}
                                {option.name}
                            </option>
                        ))}
                    </select>
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 min-h-12 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50"
                        disabled={!newRoomName.trim() || saving}
                        onClick={() => void handleCreate()}
                    >
                        <Plus size={18} className="mr-2" />
                        Add Room
                    </button>
                </div>

                {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
                {itemsWarning && <p className="text-yellow-500 text-sm mt-2">{itemsWarning}</p>}

                {rooms.length === 0 ? (
                    <p className="text-gray-400 mt-3">No rooms yet. Add one above.</p>
                ) : (
                    listRows.map(option => {
                        const room = rooms.find(candidate => candidate.id === option.id);
                        if (!room) return null;
                        const itemCount = itemCountFor(room.id);
                        const isRenaming = renamingId === room.id;
                        const isConfirmingDelete = confirmDeleteId === room.id;

                        return (
                            <div
                                key={room.id}
                                className="flex items-center gap-2 py-2 border-b border-gray-700 last:border-b-0"
                                style={{ paddingLeft: option.depth * 16 }}
                            >
                                {isRenaming ? (
                                    <>
                                        <input
                                            type="text"
                                            aria-label={`Rename ${room.name}`}
                                            className="flex-1 min-w-0 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                            value={renameValue}
                                            onChange={event => setRenameValue(event.target.value)}
                                            onKeyDown={event => {
                                                if (event.key === 'Enter') void handleRenameSubmit(room.id);
                                                if (event.key === 'Escape') setRenamingId(null);
                                            }}
                                            autoFocus
                                        />
                                        <button
                                            aria-label="Save room name"
                                            className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                                            disabled={saving || !renameValue.trim()}
                                            onClick={() => void handleRenameSubmit(room.id)}
                                        >
                                            <Check size={16} />
                                        </button>
                                        <button
                                            aria-label="Cancel rename"
                                            className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
                                            onClick={() => setRenamingId(null)}
                                        >
                                            <X size={16} />
                                        </button>
                                    </>
                                ) : isConfirmingDelete ? (
                                    <>
                                        <span className="flex-1 min-w-0 break-words text-sm text-amber-500">
                                            {itemCount > 0
                                                ? `${itemCount} item${itemCount !== 1 ? 's' : ''} will be unassigned. `
                                                : ''}
                                            Delete "{room.name}"?
                                        </span>
                                        <button
                                            className="bg-red-500 text-white px-3 py-2 min-h-12 min-w-12 rounded-lg hover:bg-red-600 transition-colors disabled:opacity-50"
                                            disabled={saving}
                                            onClick={() => void handleDeleteConfirm(room.id)}
                                        >
                                            Yes
                                        </button>
                                        <button
                                            aria-label="Cancel delete"
                                            className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
                                            onClick={() => setConfirmDeleteId(null)}
                                        >
                                            <X size={16} />
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <span className="flex-1 min-w-0 break-words font-medium">{room.name}</span>
                                        <span className="shrink-0 text-gray-400 text-sm mr-2">
                                            {itemCount} {itemCount === 1 ? 'item' : 'items'}
                                        </span>
                                        <button
                                            aria-label={`Rename ${room.name}`}
                                            title="Rename"
                                            className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors disabled:opacity-50"
                                            disabled={saving}
                                            onClick={() => handleRenameStart(room)}
                                        >
                                            <Edit size={16} />
                                        </button>
                                        <button
                                            aria-label={`Delete ${room.name}`}
                                            title="Delete"
                                            className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors disabled:opacity-50"
                                            disabled={saving}
                                            onClick={() => handleDeleteRequest(room.id)}
                                        >
                                            <X size={16} />
                                        </button>
                                    </>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </>
    );
};

export default RoomManager;
