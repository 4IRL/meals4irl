import { useState } from 'react';
import { X } from 'lucide-react';

import { containerUnitOptions } from '../../assets/constants';
import { PantryItem, PantryItemUpdate, Room } from '../../types/MealPlanTypes';
import { pantryAPI } from '../../apiServiceClasses/pantryAPI';
import { buildRoomOptions } from '../../lib/rooms';
import { inputClasses, labelClasses } from './formStyles';

// Edit modal for a pantry row: instance fields only (qty, container size/unit,
// room, brand, store, dates) → PUT /pantry_item/{id}. The ingredient link is
// not editable here — re-linking an item is a delete/re-create concern.

type EditPantryItemModalProps = {
    item: PantryItem;
    itemName: string;
    rooms: Room[];
    onClose: () => void;
    refreshPantry: () => void;
};

const EditPantryItemModal = ({
    item,
    itemName,
    rooms,
    onClose,
    refreshPantry
}: EditPantryItemModalProps) => {
    // String(item.qty), not formatQty: the display formatter rounds to 0.01,
    // and an unrelated edit must not silently PUT a rounded quantity.
    const [qty, setQty] = useState<string>(String(item.qty));
    const [containerSize, setContainerSize] = useState<string>(String(item.containerSize));
    const [containerUnit, setContainerUnit] = useState<string>(item.containerUnit);
    const [roomId, setRoomId] = useState<string>(item.room_id != null ? String(item.room_id) : '');
    const [brand, setBrand] = useState<string>(item.brand ?? '');
    const [store, setStore] = useState<string>(item.store ?? '');
    const [lastStocked, setLastStocked] = useState<string>(item.lastStocked);
    const [expiryDate, setExpiryDate] = useState<string>(item.expiryDate ?? '');
    const [saving, setSaving] = useState<boolean>(false);
    const [formError, setFormError] = useState<string | null>(null);

    const roomOptions = buildRoomOptions(rooms);

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        // Number('') === 0, so a blank quantity would silently save qty 0 —
        // reject empty/whitespace input before parsing. A blank container size
        // parses to 0 and is caught by the <= 0 check below.
        if (qty.trim() === '') {
            setFormError('Quantity is required.');
            return;
        }
        const parsedQty = Number(qty);
        const parsedContainerSize = Number(containerSize);

        if (!Number.isFinite(parsedQty) || parsedQty < 0) {
            setFormError('Quantity must be 0 or more.');
            return;
        }
        if (!Number.isFinite(parsedContainerSize) || parsedContainerSize <= 0) {
            setFormError('Container size must be greater than 0.');
            return;
        }
        if (lastStocked === '') {
            setFormError('Stocked-on date is required.');
            return;
        }
        setFormError(null);
        setSaving(true);
        try {
            await pantryAPI.updatePantry(item.id, {
                qty: parsedQty,
                containerSize: parsedContainerSize,
                // Cast: the select normally only offers containerUnitOptions,
                // but a stored out-of-vocabulary unit is deliberately kept
                // selectable (defensive-rendering path below), so the state
                // stays string and the backend remains the validator of record.
                containerUnit: containerUnit as PantryItemUpdate['containerUnit'],
                room_id: roomId === '' ? null : Number(roomId),
                // Explicit null clears the optional text/date fields server-side
                // (PUT is exclude_unset partial update — omitting would keep them).
                brand: brand.trim() || null,
                store: store.trim() || null,
                // Never ''/null: a cleared date is rejected in validation above.
                lastStocked,
                expiryDate: expiryDate || null
            });
            refreshPantry();
            onClose();
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Failed to update item');
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-20">
            <form
                className="bg-gray-800 rounded-lg p-6 w-full max-w-md border border-gray-700 max-h-full overflow-y-auto"
                // Validation is handled in handleSubmit with inline error text;
                // native bubbles would block submit and mask those messages.
                noValidate
                onSubmit={handleSubmit}
            >
                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold">Edit {itemName || 'Pantry Item'}</h3>
                    <button
                        type="button"
                        aria-label="Close edit modal"
                        className="p-2 rounded-full hover:bg-gray-700"
                        onClick={onClose}
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="flex gap-4 mb-4">
                    <div className="flex-1">
                        <label htmlFor="edit-qty" className={labelClasses}>
                            Quantity
                        </label>
                        <input
                            id="edit-qty"
                            type="number"
                            min="0"
                            step="0.01"
                            className={inputClasses}
                            value={qty}
                            onChange={event => setQty(event.target.value)}
                        />
                    </div>
                    <div className="flex-1">
                        <label htmlFor="edit-container-size" className={labelClasses}>
                            Container Size
                        </label>
                        <input
                            id="edit-container-size"
                            type="number"
                            min="0.01"
                            step="0.01"
                            className={inputClasses}
                            value={containerSize}
                            onChange={event => setContainerSize(event.target.value)}
                        />
                    </div>
                    <div className="flex-1">
                        <label htmlFor="edit-container-unit" className={labelClasses}>
                            Container Unit
                        </label>
                        <select
                            id="edit-container-unit"
                            className={inputClasses}
                            value={containerUnit}
                            onChange={event => setContainerUnit(event.target.value)}
                        >
                            {/* Keep a stored unit outside the standard list selectable */}
                            {!(containerUnitOptions as readonly string[]).includes(containerUnit) && (
                                <option value={containerUnit}>{containerUnit}</option>
                            )}
                            {containerUnitOptions.map(unit => (
                                <option key={unit} value={unit}>
                                    {unit}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="mb-4">
                    <label htmlFor="edit-room" className={labelClasses}>
                        Room
                    </label>
                    <select
                        id="edit-room"
                        className={inputClasses}
                        value={roomId}
                        onChange={event => setRoomId(event.target.value)}
                    >
                        <option value="">No room</option>
                        {/* Keep a stale room_id (deleted/orphaned room) visible and
                            selectable rather than rendering an unselected select. */}
                        {roomId !== '' &&
                            !roomOptions.some(option => String(option.id) === roomId) && (
                                <option value={roomId}>(unknown room)</option>
                            )}
                        {roomOptions.map(option => (
                            <option key={option.id} value={option.id}>
                                {'  '.repeat(option.depth)}
                                {option.name}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="flex gap-4 mb-4">
                    <div className="flex-1">
                        <label htmlFor="edit-brand" className={labelClasses}>
                            Brand
                        </label>
                        <input
                            id="edit-brand"
                            type="text"
                            className={inputClasses}
                            value={brand}
                            onChange={event => setBrand(event.target.value)}
                        />
                    </div>
                    <div className="flex-1">
                        <label htmlFor="edit-store" className={labelClasses}>
                            Store
                        </label>
                        <input
                            id="edit-store"
                            type="text"
                            className={inputClasses}
                            value={store}
                            onChange={event => setStore(event.target.value)}
                        />
                    </div>
                </div>

                <div className="flex gap-4 mb-4">
                    <div className="flex-1">
                        <label htmlFor="edit-last-stocked" className={labelClasses}>
                            Stocked on
                        </label>
                        <input
                            id="edit-last-stocked"
                            type="date"
                            className={inputClasses}
                            value={lastStocked}
                            onChange={event => setLastStocked(event.target.value)}
                        />
                    </div>
                    <div className="flex-1">
                        <label htmlFor="edit-expiry" className={labelClasses}>
                            Expiry Date
                        </label>
                        <input
                            id="edit-expiry"
                            type="date"
                            className={inputClasses}
                            value={expiryDate}
                            onChange={event => setExpiryDate(event.target.value)}
                        />
                    </div>
                </div>

                {formError && <p className="text-red-500 text-sm mb-4">{formError}</p>}

                {/* Footer Buttons */}
                <div className="flex justify-end">
                    <button
                        type="submit"
                        className="bg-indigo-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                        disabled={saving}
                    >
                        {saving ? 'Saving…' : 'Save Changes'}
                    </button>
                    <button
                        type="button"
                        className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors"
                        onClick={onClose}
                    >
                        Cancel
                    </button>
                </div>
            </form>
        </div>
    );
};

export default EditPantryItemModal;
