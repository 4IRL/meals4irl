import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

import { Ingredient, IngredientCreate, PantryItem, Room, Store } from '@/types/MealPlanTypes';
import { pantryAPI } from '@/api/pantryAPI';
import { storesAPI } from '@/api/storesAPI';
import { formatQtyUnit } from '@/lib/format';
import {
    addSavedNote,
    asSentence,
    errorReason,
    productEditChanged,
    saveProductLinks,
    withSavedNote,
    type SaveProgress
} from '@/lib/productSave';
import { productLabel } from '@/lib/products';
import { buildRoomOptions } from '@/lib/rooms';
import { useProductEditFields } from '@/hooks/useProductEditFields';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import ProductEditFields from '@/components/Pantry/ScanModal/ProductEditFields';

// Edit modal for a pantry row. The stock fields (qty, room, dates) save through
// PUT /pantry_item/{id}. Below them, once the stores load, the row's Product
// store and ingredient link are editable; those belong to the Product, so a
// change applies to every pantry row of it. One Save runs the pantry PUT, then,
// only when the store or ingredient changed, the shared product save chain
// (lib/productSave). The Product's name, brand, size and
// unit are shown read-only; re-pointing a row at another Product is not offered here.

type EditPantryItemModalProps = {
    item: PantryItem;
    rooms: Room[];
    ingredients: Ingredient[];
    checkDBForIngredient: (ingredient: IngredientCreate) => Promise<number>;
    onClose: () => void;
    refreshPantry: () => void;
};

type StoresState = 'loading' | 'loaded' | 'error';

const EditPantryItemModal = ({
    item,
    rooms,
    ingredients,
    checkDBForIngredient,
    onClose,
    refreshPantry
}: EditPantryItemModalProps) => {
    const titleId = useId();
    // Whether the current press started on the backdrop itself. A press that
    // starts inside the dialog and is released over the backdrop fires click on
    // the backdrop; it must not close the modal and lose edits.
    const pressStartedOnBackdropRef = useRef(false);
    // String(item.qty), not formatQty: the display formatter rounds to 0.01,
    // and an unrelated edit must not silently PUT a rounded quantity.
    const [qty, setQty] = useState<string>(String(item.qty));
    const [roomId, setRoomId] = useState<string>(item.room_id != null ? String(item.room_id) : '');
    const [lastStocked, setLastStocked] = useState<string>(item.lastStocked);
    const [expiryDate, setExpiryDate] = useState<string>(item.expiryDate ?? '');
    const [saving, setSaving] = useState<boolean>(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [stores, setStores] = useState<Store[]>([]);
    const [storesState, setStoresState] = useState<StoresState>('loading');
    const [storesError, setStoresError] = useState<string | null>(null);

    const { storeId, setStoreId, fieldsProps, buildPayload } = useProductEditFields(item.product, ingredients);

    // Neither the mount load nor a Retry may set state after the modal closes.
    const mountedRef = useRef(true);
    const openerRef = useRef<HTMLElement | null>(
        document.activeElement instanceof HTMLElement ? document.activeElement : null
    );

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    // Return focus to the row button that opened the modal, if it still exists.
    useEffect(() => {
        const opener = openerRef.current;
        return () => {
            if (opener?.isConnected) opener.focus();
        };
    }, []);

    // Escape dismisses the modal, except while a save is in flight (U6/U9).
    useEffect(() => {
        if (saving) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [saving, onClose]);

    // Keeps storesError while a Retry is pending, so the message and its button stay.
    const loadStores = useCallback(async () => {
        setStoresState('loading');
        try {
            const list = await storesAPI.getStores();
            if (!mountedRef.current) return;
            setStores([...list].sort((a, b) => a.name.localeCompare(b.name)));
            setStoresState('loaded');
            setStoresError(null);
        } catch (err) {
            console.error('Failed to load stores:', err);
            if (!mountedRef.current) return;
            setStoresError(`Could not load stores: ${asSentence(errorReason(err))}`);
            setStoresState('error');
        }
    }, []);

    useEffect(() => {
        void loadStores();
    }, [loadStores]);

    const roomOptions = buildRoomOptions(rooms);
    const { brand, containerSize, containerUnit } = item.product;
    const productSummary = `${brand ? `${brand} · ` : ''}${formatQtyUnit(containerSize, containerUnit)}`;

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        // Number('') === 0, so a blank quantity would silently save qty 0 —
        // reject empty/whitespace input before parsing.
        if (qty.trim() === '') {
            setFormError('Quantity is required.');
            return;
        }
        const parsedQty = Number(qty);

        if (!Number.isFinite(parsedQty) || parsedQty < 0) {
            setFormError('Quantity must be 0 or more.');
            return;
        }
        if (lastStocked === '') {
            setFormError('Stocked-on date is required.');
            return;
        }
        // The product fields exist only once the stores load; an unchanged
        // product skips the product step entirely.
        const built = storesState === 'loaded' ? buildPayload() : null;
        if (built && 'error' in built) {
            setFormError(built.error);
            return;
        }
        const productPayload =
            built && productEditChanged(item.product, built.payload) ? built.payload : null;

        setFormError(null);
        setSaving(true);
        // The pantry PUT runs first; a later failure says the stock was saved.
        const progress: SaveProgress = { failedStep: 'Could not update pantry item', savedNote: null };
        try {
            await pantryAPI.updatePantry(item.id, {
                qty: parsedQty,
                // Explicit null clears room_id/expiryDate server-side (PUT is
                // an exclude_unset partial update — omitting would keep them).
                room_id: roomId === '' ? null : Number(roomId),
                // Never ''/null: a cleared date is rejected in validation above.
                lastStocked,
                expiryDate: expiryDate || null
            });
            addSavedNote(progress, 'Stock changes were saved.');
            if (productPayload) {
                await saveProductLinks(item.product, productPayload, progress, { checkDBForIngredient });
            }
            refreshPantry();
            onClose();
        } catch (err) {
            setFormError(
                withSavedNote(progress, `${progress.failedStep}: ${asSentence(errorReason(err))}`)
            );
            // A write already landed, so reload the rows behind the open modal.
            if (progress.savedNote) refreshPantry();
            setSaving(false);
        }
    };

    return (
        <div
            className="fixed inset-0 p-4 bg-black/75 flex items-center justify-center z-20"
            data-testid="edit-pantry-item-backdrop"
            onMouseDown={event => {
                pressStartedOnBackdropRef.current = event.target === event.currentTarget;
            }}
            onClick={event => {
                const pressStartedOnBackdrop = pressStartedOnBackdropRef.current;
                pressStartedOnBackdropRef.current = false;
                if (pressStartedOnBackdrop && event.target === event.currentTarget && !saving) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="bg-gray-800 rounded-lg p-4 sm:p-6 w-full max-w-md border border-gray-700 max-h-full overflow-y-auto"
            >
                <form
                    // Validation is handled in handleSubmit with inline error text;
                    // native bubbles would block submit and mask those messages.
                    noValidate
                    onSubmit={handleSubmit}
                >
                    {/* Header */}
                    <div className="flex justify-between items-center mb-2">
                        <h3 id={titleId} className="min-w-0 text-xl font-bold [overflow-wrap:anywhere]">
                            Edit {item.product.name}
                        </h3>
                        <button
                            type="button"
                            aria-label="Close edit modal"
                            className="shrink-0 min-h-12 min-w-12 flex items-center justify-center p-2 rounded-full hover:bg-gray-700 disabled:opacity-50"
                            disabled={saving}
                            onClick={onClose}
                        >
                            <X size={20} />
                        </button>
                    </div>
                    {/* Read-only: the Product governs brand, size and unit. One
                        string, so it renders as a single text node. */}
                    <p className="mb-4 text-sm font-medium text-gray-300">{productSummary}</p>

                    <div className="flex gap-4 mb-4">
                        <div className="flex-1 min-w-0">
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
                        <div className="flex-1 min-w-0">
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
                        <div className="flex-1 min-w-0">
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

                    {storesState === 'loaded' && (
                        <ProductEditFields
                            product={item.product}
                            stores={stores}
                            storeId={storeId}
                            onStoreChange={setStoreId}
                            fieldsProps={fieldsProps}
                            note={`Store and ingredient belong to the product: changes apply to every pantry row of ${productLabel(item.product)}.`}
                        />
                    )}
                    {/* The button sits after the <p>, so the message is the <p>'s whole text. */}
                    {storesError !== null && storesState !== 'loaded' && (
                        <div className="mb-4">
                            <p className="text-red-500 text-sm mb-2">{storesError}</p>
                            <button
                                type="button"
                                className="min-h-12 px-4 rounded-lg bg-gray-600 text-white hover:bg-gray-500 transition-colors disabled:opacity-50"
                                disabled={storesState === 'loading'}
                                onClick={() => void loadStores()}
                            >
                                {storesState === 'loading' ? 'Retrying…' : 'Retry'}
                            </button>
                        </div>
                    )}

                    {formError && <p className="text-red-500 text-sm mb-4">{formError}</p>}

                    {/* Footer Buttons */}
                    <div className="flex justify-end">
                        <button
                            type="submit"
                            className="min-h-12 bg-indigo-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                            disabled={saving}
                        >
                            {saving ? 'Saving…' : 'Save Changes'}
                        </button>
                        <button
                            type="button"
                            className="min-h-12 bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-50"
                            disabled={saving}
                            onClick={onClose}
                        >
                            Cancel
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default EditPantryItemModal;
