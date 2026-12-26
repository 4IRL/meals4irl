import { useEffect, useRef, useState } from 'react';
import { ArchiveRestore, Check, Minus, Plus } from 'lucide-react';
import dayjs from 'dayjs';

import { PantryItem, Product, Room } from '@/types/MealPlanTypes';
import { formatQty, formatQtyUnit } from '@/lib/format';

// Known-product "list mode": listed instances with fractional quantity steppers
// (0 → archive confirm handled by the parent), an archived-instances section
// with Restore, and an "Add another" instance form prefilled from the product.
// Ported from barcode-scanner's ScanModal list mode / ArchivedInstanceRow.

export interface AddInstancePayload {
    qty: number;
    room_id: number | null;
    lastStocked: string;
}

type InstanceListProps = {
    product: Product;
    instances: PantryItem[];
    rooms: Room[];
    saving: boolean;
    onCommitQty: (item: PantryItem, qty: number) => void;
    onRestore: (item: PantryItem) => void;
    onAddInstance: (payload: AddInstancePayload) => Promise<boolean>;
};

// Deliberately flat room name (not the hierarchical getRoomPath from
// frontend/lib/rooms.ts) — this single-product scan context doesn't need the
// full room path, so a plain name keeps the row compact.
const roomName = (rooms: Room[], roomId: number | null | undefined): string =>
    rooms.find(room => room.id === roomId)?.name ?? 'No room';

type InstanceRowProps = {
    item: PantryItem;
    product: Product;
    rooms: Room[];
    saving: boolean;
    onCommitQty: (item: PantryItem, qty: number) => void;
};

const InstanceRow = ({ item, product, rooms, saving, onCommitQty }: InstanceRowProps) => {
    const [qtyText, setQtyText] = useState<string>(formatQty(item.qty));

    // Re-sync the stepper after the parent commits an update — but only for a qty
    // that actually changed. React runs this effect on mount too, where it is pure
    // redundancy (useState already seeded qtyText from item.qty); if that mount pass
    // lands after the user has typed, it silently reverts the edit and unmounts the
    // dirty-gated Save button with it. Tracking the last synced qty in a ref skips
    // the mount run without suppressing a genuine server-side update.
    const syncedQty = useRef(item.qty);
    useEffect(() => {
        if (syncedQty.current === item.qty) return;
        syncedQty.current = item.qty;
        setQtyText(formatQty(item.qty));
    }, [item.qty]);

    // Empty/unparseable/non-finite input (e.g. "1e400" overflowing to Infinity,
    // which JSON.stringify would silently serialize as null) coerces to 0 →
    // the parent's archive-confirm path. Clamped so typing a negative value
    // directly can't produce a negative qty (the +/- steppers already clamp
    // via Math.max(0, ...) below).
    const parsedQtyRaw = Number(qtyText);
    const parsedQty = Math.max(0, Number.isFinite(parsedQtyRaw) ? parsedQtyRaw : 0);
    // Compare in display precision: qtyText is seeded from formatQty(item.qty)
    // (2-decimal rounding), so comparing against raw item.qty would render a
    // stored qty with >2 decimals dirty on mount and Save would silently round
    // the server value.
    const dirty = parsedQty !== Number(formatQty(item.qty));

    const step = (delta: number) => setQtyText(formatQty(Math.max(0, parsedQty + delta)));

    return (
        <div className="flex flex-wrap items-center justify-between gap-2 py-3 border-b border-gray-700 last:border-b-0">
            <div className="flex-1 min-w-48 [overflow-wrap:anywhere]">
                <p className="font-medium">{product.name}</p>
                <p className="text-sm text-gray-400">
                    {formatQtyUnit(product.containerSize, product.containerUnit)}
                    {product.brand ? ` · ${product.brand}` : ''}
                    {` · ${roomName(rooms, item.room_id)}`}
                </p>
            </div>
            <div className="flex items-center gap-1 ml-auto">
                <button
                    aria-label="Decrease quantity"
                    className="min-h-12 min-w-12 flex items-center justify-center p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
                    onClick={() => step(-1)}
                >
                    <Minus size={16} />
                </button>
                <input
                    aria-label="Quantity"
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-20 p-2 text-center border rounded-lg bg-gray-700 border-gray-600 text-white"
                    value={qtyText}
                    onChange={event => setQtyText(event.target.value)}
                />
                <button
                    aria-label="Increase quantity"
                    className="min-h-12 min-w-12 flex items-center justify-center p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
                    onClick={() => step(1)}
                >
                    <Plus size={16} />
                </button>
                {dirty && (
                    <button
                        aria-label="Save quantity"
                        className="min-h-12 min-w-12 flex items-center justify-center p-2 bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                        disabled={saving}
                        onClick={() => onCommitQty(item, parsedQty)}
                    >
                        <Check size={16} />
                    </button>
                )}
            </div>
        </div>
    );
};

const InstanceList = ({
    product,
    instances,
    rooms,
    saving,
    onCommitQty,
    onRestore,
    onAddInstance
}: InstanceListProps) => {
    const [showAddForm, setShowAddForm] = useState<boolean>(false);
    const [addQty, setAddQty] = useState<string>('1');
    const [addRoomId, setAddRoomId] = useState<string>('');
    const [addLastStocked, setAddLastStocked] = useState<string>(dayjs().format('YYYY-MM-DD'));
    const [addError, setAddError] = useState<string | null>(null);

    const listedInstances = instances.filter(item => item.listed);
    const archivedInstances = instances.filter(item => !item.listed);

    const handleAdd = async () => {
        const qty = Number(addQty);
        if (!Number.isFinite(qty) || qty <= 0) {
            setAddError('Quantity must be greater than 0.');
            return;
        }
        setAddError(null);
        const succeeded = await onAddInstance({
            qty,
            room_id: addRoomId === '' ? null : Number(addRoomId),
            // A cleared date input submits '' which the backend 422s — fall back to today.
            lastStocked: addLastStocked || dayjs().format('YYYY-MM-DD')
        });
        if (succeeded) {
            setShowAddForm(false);
            setAddQty('1');
            setAddRoomId('');
            setAddLastStocked(dayjs().format('YYYY-MM-DD'));
        }
    };

    return (
        <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            {listedInstances.length > 0 ? (
                <>
                    <p className="text-sm text-gray-400 mb-1">
                        Adjust an existing entry, or add another:
                    </p>
                    {listedInstances.map(item => (
                        <InstanceRow
                            key={item.id}
                            item={item}
                            product={product}
                            rooms={rooms}
                            saving={saving}
                            onCommitQty={onCommitQty}
                        />
                    ))}
                </>
            ) : (
                <p className="text-sm text-gray-400 mb-1">
                    This product is known but has no active pantry entries.
                </p>
            )}

            {archivedInstances.length > 0 && (
                <div className="mt-4">
                    <p className="text-xs uppercase tracking-widest text-gray-500 mb-2">
                        Previously removed
                    </p>
                    {archivedInstances.map(item => (
                        <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-3 border-b border-gray-700 last:border-b-0"
                        >
                            <div className="flex-1 min-w-48 [overflow-wrap:anywhere]">
                                <p className="font-medium">{product.name}</p>
                                <p className="text-sm text-gray-400">
                                    {formatQtyUnit(product.containerSize, product.containerUnit)}
                                    {product.brand ? ` · ${product.brand}` : ''}
                                    {` · Was in: ${roomName(rooms, item.room_id)}`}
                                </p>
                            </div>
                            <button
                                className="ml-auto min-h-12 bg-gray-700 text-white px-3 py-2 rounded-lg hover:bg-gray-600 transition-colors flex items-center disabled:opacity-50"
                                disabled={saving}
                                onClick={() => onRestore(item)}
                            >
                                <ArchiveRestore size={16} className="mr-2" />
                                Restore
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {showAddForm ? (
                <div className="mt-4 bg-gray-700/50 rounded-lg p-4">
                    <p className="font-medium mb-3 [overflow-wrap:anywhere]">
                        Add another {formatQtyUnit(product.containerSize, product.containerUnit)} {product.name}
                    </p>
                    <div className="flex flex-wrap gap-4 mb-4">
                        <div>
                            <label htmlFor="add-instance-qty" className="block text-sm font-medium mb-1">
                                Quantity
                            </label>
                            <input
                                id="add-instance-qty"
                                type="number"
                                min="0.01"
                                step="0.01"
                                className="w-24 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                value={addQty}
                                onChange={event => setAddQty(event.target.value)}
                            />
                        </div>
                        <div>
                            <label htmlFor="add-instance-room" className="block text-sm font-medium mb-1">
                                Room
                            </label>
                            <select
                                id="add-instance-room"
                                className="w-40 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                value={addRoomId}
                                onChange={event => setAddRoomId(event.target.value)}
                            >
                                <option value="">No room</option>
                                {rooms.map(room => (
                                    <option key={room.id} value={room.id}>
                                        {room.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="add-instance-stocked" className="block text-sm font-medium mb-1">
                                Stocked on
                            </label>
                            <input
                                id="add-instance-stocked"
                                type="date"
                                className="p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                value={addLastStocked}
                                onChange={event => setAddLastStocked(event.target.value)}
                            />
                        </div>
                    </div>
                    {addError && <p className="text-red-500 text-sm mb-3">{addError}</p>}
                    <div className="flex justify-end">
                        <button
                            className="min-h-12 bg-gray-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-gray-500 transition-colors"
                            onClick={() => setShowAddForm(false)}
                        >
                            Cancel
                        </button>
                        <button
                            className="min-h-12 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                            disabled={saving}
                            onClick={handleAdd}
                        >
                            {saving ? 'Saving…' : 'Save'}
                        </button>
                    </div>
                </div>
            ) : (
                <div className="mt-4">
                    <button
                        className="min-h-12 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50"
                        onClick={() => setShowAddForm(true)}
                    >
                        <Plus size={16} className="mr-2" />
                        Add another
                    </button>
                </div>
            )}
        </div>
    );
};

export default InstanceList;
