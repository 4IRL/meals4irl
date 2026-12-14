import { useCallback, useEffect, useRef, useState } from "react";
import { X, Plus, Edit, ScanLine, ArchiveRestore } from 'lucide-react';

import PantrySearchBar from "./PantrySearchBar";
import EditPantryItemModal from "./EditPantryItemModal";
import ScanModal, { PantryItemModalMode } from "./ScanModal/_ScanModal";
import AttachBarcodeModal from "./AttachBarcodeModal";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { Ingredient, IngredientCreate, PantryItem, Room } from "@/types/MealPlanTypes";
import { pantryAPI } from "@/api/pantryAPI";
import { ingredientsAPI } from "@/api/ingredientsAPI";
import { roomsAPI } from "@/api/roomsAPI";
import { groceryAPI } from "@/api/groceryAPI";
import { formatQty, formatQtyUnit } from "@/lib/format";
import { restorePantryItem } from "@/lib/pantry";
import { buildRoomOptions, getRoomPath } from "@/lib/rooms";

type PantryProps = {
    checkDBForIngredient: (ingredientFormData: IngredientCreate) => Promise<number>;
}

// Room filter: 'all', 'unassigned' (room_id null; labelled "No room (N)"), or a
// room id as a string.
const ALL_ROOMS = 'all';
const UNASSIGNED = 'unassigned';

const Pantry = ({checkDBForIngredient}: PantryProps) => {
    const [pantry, setPantry] = useState<PantryItem[]>([]);
    const [ingredients, setIngredients] = useState<Ingredient[]>([]);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    // Set when a background refresh fails (post-mutation refetch, a modal's
    // refreshPantry, or the archived toggle): the server state may have moved
    // on but the visible list no longer reflects it.
    const [listStale, setListStale] = useState<boolean>(false);
    // In-flight guard for row mutations: blocks rapid double-clicks from
    // firing duplicate archive/restore PUTs.
    const [actionBusy, setActionBusy] = useState<boolean>(false);
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [roomFilter, setRoomFilter] = useState<string>(ALL_ROOMS);
    const [showOutOfStock, setShowOutOfStock] = useState<boolean>(false);
    const [showArchived, setShowArchived] = useState<boolean>(false);
    // "Scan Item" and "Add Item" open the same modal; null = closed.
    const [itemModalMode, setItemModalMode] = useState<PantryItemModalMode | null>(null);
    const [editItem, setEditItem] = useState<PantryItem | null>(null);
    // The row whose "Attach barcode" was clicked; null = closed.
    const [barcodeItem, setBarcodeItem] = useState<PantryItem | null>(null);
    // The row whose X was clicked, awaiting the archive dialog's answer.
    const [archiveCandidate, setArchiveCandidate] = useState<PantryItem | null>(null);
    // Products with an unchecked grocery line (their row hides "Add to Grocery
    // List"); null = unknown (not loaded yet, or the last load failed), which
    // hides every row's button.
    const [listedProductIds, setListedProductIds] = useState<Set<number> | null>(null);
    const [groceryListError, setGroceryListError] = useState<boolean>(false);
    // True while the grocery-list load is in flight (disables Retry).
    const [groceryLoading, setGroceryLoading] = useState<boolean>(false);

    const initialLoadRef = useRef(true);
    // Only the latest in-flight fetch may write state, so an out-of-order
    // response can't set or clear the staleness notice incorrectly.
    const fetchSeqRef = useRef(0);
    // Same latest-wins guard for the grocery-list load.
    const grocerySeqRef = useRef(0);
    // False after unmount, so an async action never sets state on a gone component.
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    // Listed rows with no room (e.g. a grocery restock with no prior room); the
    // count shown on the "No room" filter option.
    const noRoomCount = pantry.filter(item => item.listed && item.room_id == null).length;

    // Filters pantry by archived state, room, stock, and the user's substring search
    const filteredPantryItems: PantryItem[] = pantry.filter(item => {
        // Archived rows only appear under the toggle (the default fetch already
        // excludes them server-side; this guards the toggle-off re-render window).
        if (item.listed === false && !showArchived) return false;
        if (roomFilter === UNASSIGNED && item.room_id != null) return false;
        if (roomFilter !== ALL_ROOMS && roomFilter !== UNASSIGNED &&
            item.room_id !== Number(roomFilter)) return false;
        // Out-of-stock hiding applies to active rows; archived rows are shown
        // regardless (most sit at qty 0, which is why they were archived).
        if (item.listed !== false && !showOutOfStock && item.qty <= 0) return false;

        // Search matches the Product's name and brand, and its linked
        // ingredient's name and qualifiers. Rows whose Product has no
        // ingredient stay visible; an empty query matches every row.
        const ingredient = ingredients.find(ing => ing.id === item.product.ingredient_id);
        const searchStrings = [
            item.product.name,
            item.product.brand,
            ingredient?.name,
            ...(ingredient?.qualifiers ?? [])
        ].filter((searchString): searchString is string => searchString != null);
        const normalizedQuery = searchQuery.toLowerCase();
        return searchStrings.some(searchString =>
            searchString.toLowerCase().includes(normalizedQuery)
        );
    })

    // Returns true when the fetch succeeded so callers can react to a failed
    // background refresh. Background failures also surface the staleness
    // notice here, so every caller path (row actions, modal refreshPantry
    // props, the archived toggle) behaves consistently — and any successful
    // fetch clears it.
    const fetchPantry = useCallback(async (initialLoad = false): Promise<boolean> => {
        const fetchSeq = ++fetchSeqRef.current;
        try {
            // No setLoading(true) here: refreshes must not trip the loading
            // early-return, or open modals (e.g. ScanModal) unmount mid-flow.
            const pantry = await pantryAPI.getPantryItems(
                showArchived ? { include_unlisted: true } : undefined
            );
            const ingredients = await ingredientsAPI.getIngredients();
            const rooms = await roomsAPI.getRooms();
            if (fetchSeq === fetchSeqRef.current) {
                setPantry(pantry);
                setIngredients(ingredients);
                setRooms(rooms);
                setError(null);
                // Any successful fetch means the list is current again.
                setListStale(false);
            }
            return true;
        } catch (err) {
            // Only the initial load may replace the panel with the error view;
            // a failed background refresh (e.g. ScanModal's post-commit
            // refreshPantry) must not unmount an open modal mid-flow, so
            // non-initial failures surface the lightweight staleness notice
            // instead of the error page.
            if (fetchSeq === fetchSeqRef.current) {
                if (initialLoad) {
                    setError(err instanceof Error ? err.message : 'Failed to load ingredients');
                } else {
                    setListStale(true);
                }
            }
            console.error('Load ingredients error:', err);
            return false;
        } finally {
            setLoading(false);
        }
        // Only showArchived changes the request; every setter here is stable.
    }, [showArchived]);

    // Initial load, and refetch whenever the archived toggle changes fetch params.
    useEffect(() => {
        fetchPantry(initialLoadRef.current);
        initialLoadRef.current = false;
    }, [fetchPantry]);

    // Loaded on its own, apart from fetchPantry, so a grocery failure never
    // blocks the pantry.
    const loadGroceryList = useCallback(async () => {
        const grocerySeq = ++grocerySeqRef.current;
        setGroceryLoading(true);
        try {
            const lines = await groceryAPI.getGroceryItems();
            if (grocerySeq !== grocerySeqRef.current) return;
            const productIds = new Set<number>();
            for (const line of lines) {
                if (line.product_id != null) productIds.add(line.product_id);
            }
            setListedProductIds(productIds);
            setGroceryListError(false);
        } catch (err) {
            if (grocerySeq !== grocerySeqRef.current) return;
            setListedProductIds(null);
            setGroceryListError(true);
            console.error('Load grocery list error:', err);
        } finally {
            if (grocerySeq === grocerySeqRef.current) setGroceryLoading(false);
        }
    }, []);

    useEffect(() => {
        loadGroceryList();
    }, [loadGroceryList]);

    // One container of the row's Product (an upsert: a checked line comes back
    // unchecked at qty 1), then refetch so the row's button hides.
    const addToGroceryList = async (item: PantryItem) => {
        if (actionBusy) return;
        setActionError(null);
        setActionBusy(true);
        try {
            await groceryAPI.createGroceryItem({ product_id: item.product_id, qty: 1 });
        } catch (err) {
            console.error('Add to grocery list error:', err);
            if (!mountedRef.current) return;
            setActionError(err instanceof Error ? err.message : 'Failed to add to grocery list');
            setActionBusy(false);
            return;
        }
        if (!mountedRef.current) return;
        // loadGroceryList never throws: a failed refetch shows its own notice.
        await loadGroceryList();
        if (!mountedRef.current) return;
        setActionBusy(false);
    };

    // X button: asks first, then soft-deletes (listed:false) — rows are never DELETEd.
    const archiveItem = (item: PantryItem) => {
        if (actionBusy) return;
        setArchiveCandidate(item);
    };

    // The archive dialog's confirm; it stays open (loading) until the PUT settles.
    const confirmArchive = async () => {
        if (!archiveCandidate || actionBusy) return;
        setActionError(null);
        setActionBusy(true);
        try {
            await pantryAPI.updatePantry(archiveCandidate.id, { listed: false });
            await fetchPantry();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Failed to archive item');
        } finally {
            setActionBusy(false);
            setArchiveCandidate(null);
        }
    };

    // Restore an archived row via the shared helper (same semantics as the
    // ScanModal restore).
    const restoreItem = async (item: PantryItem) => {
        if (actionBusy) return;
        setActionError(null);
        setActionBusy(true);
        try {
            await restorePantryItem(item);
            await fetchPantry();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Failed to restore item');
        } finally {
            setActionBusy(false);
        }
    };

    if (loading) return <p>Loading...</p>;
    if (error) return <p>Error: {error}</p>;

    return (
        <div className="h-full flex flex-col overflow-hidden">

            {/* Search + room filter */}
            <div className="flex gap-2 mb-6">
                <PantrySearchBar value={searchQuery} onChange={setSearchQuery} />
                <select
                    aria-label="Filter by room"
                    className="p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                    value={roomFilter}
                    onChange={event => setRoomFilter(event.target.value)}
                >
                    <option value={ALL_ROOMS}>All rooms</option>
                    <option value={UNASSIGNED}>No room ({noRoomCount})</option>
                    {buildRoomOptions(rooms).map(option => (
                        <option key={option.id} value={option.id}>
                            {getRoomPath(rooms, option.id) ?? option.name}
                        </option>
                    ))}
                </select>
            </div>

            {/* Header */}
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold">Pantry</h2>

                <div className="flex justify-end space-x-2">
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowOutOfStock(!showOutOfStock)}
                    >
                        <input
                            type="checkbox"
                            className="text-gray-300 mr-2"
                            checked={showOutOfStock}
                            onChange={() => setShowOutOfStock(!showOutOfStock)}
                            aria-label="Show Out of Stock"
                        />
                        Show Out of Stock
                    </button>
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowArchived(!showArchived)}
                    >
                        <input
                            type="checkbox"
                            className="text-gray-300 mr-2"
                            checked={showArchived}
                            onChange={() => setShowArchived(!showArchived)}
                            aria-label="Show archived"
                        />
                        Show archived
                    </button>
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setItemModalMode('scan')}
                    >
                        <ScanLine size={18} className="mr-2" />
                        Scan Item
                    </button>
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setItemModalMode('manual')}
                    >
                        <Plus size={18} className="mr-2" />
                        Add Item
                    </button>
                </div>
            </div>

            {actionError && <p className="text-red-500 mb-2">{actionError}</p>}

            {listStale && (
                <p className="text-yellow-500 mb-2" role="status">
                    The pantry list may be out of date.{' '}
                    <button className="underline" onClick={() => fetchPantry()}>
                        Refresh
                    </button>{' '}
                    to update.
                </p>
            )}

            {groceryListError && (
                <p className="text-yellow-500 mb-2" role="status">
                    Couldn't check the grocery list.{' '}
                    <button
                        className="underline disabled:opacity-50"
                        disabled={groceryLoading}
                        onClick={() => loadGroceryList()}
                    >
                        {groceryLoading ? 'Retrying…' : 'Retry'}
                    </button>
                </p>
            )}

            {/* Pantry Items */}
            <div className="bg-gray-800 rounded-lg p-4 mb-4">
                <div className="flex-grow ">
                    <div className="grid grid-cols-6 font-medium text-gray-300 pb-2 border-b border-gray-700">
                        <div>Quantity</div>
                        <div>Container Size</div>
                        <div>Item</div>
                        <div>Room</div>
                        <div>Stocked on</div>
                        <div className="text-right">Actions</div>
                    </div>

                    <div className="overflow-y-auto h-100">
                        {/* Keyed by row id: one Product can have several pantry
                            rows (one per room, or added again by the scan flow). */}
                        {filteredPantryItems.map(item => {
                            const archived = item.listed === false;
                            return (
                                <div
                                    key={item.id}
                                    className={`grid grid-cols-6 items-center${archived ? ' text-gray-500' : ''}`}
                                >
                                    <div>
                                        {!archived && (
                                            <button
                                                aria-label="Edit item"
                                                className="p-2 m-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
                                                onClick={() => setEditItem(item)}
                                            >
                                                <Edit size={16} />
                                            </button>
                                        )}
                                        {formatQty(item.qty)}x
                                    </div>
                                    <div>{formatQtyUnit(item.product.containerSize, item.product.containerUnit)}</div>
                                    <div className="font-medium">{item.product.name}</div>
                                    <div>{getRoomPath(rooms, item.room_id) ?? '—'}</div>
                                    <div>{item.qty > 0 ? new Date(item.lastStocked).toLocaleDateString() : ""}
                                    </div>
                                    <div className="flex justify-end space-x-2">
                                        {archived ? (
                                            <button
                                                className="bg-gray-700 text-white px-4 py-2 rounded-lg hover:bg-gray-600 transition-colors flex items-center disabled:opacity-50"
                                                disabled={actionBusy}
                                                onClick={() => restoreItem(item)}
                                            >
                                                <ArchiveRestore size={16} className="mr-2" />
                                                Restore
                                            </button>
                                        ) : (
                                            <>
                                                {listedProductIds !== null && !listedProductIds.has(item.product_id) && (
                                                    <button
                                                        className="bg-indigo-600 text-white px-4 py-2 min-h-12 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50"
                                                        disabled={actionBusy}
                                                        aria-label={`Add to Grocery List: ${item.product.name}`}
                                                        onClick={() => addToGroceryList(item)}
                                                    >
                                                        <Plus size={16} className="mr-2" />
                                                        Add to Grocery List
                                                    </button>
                                                )}
                                                {!item.product.barcode && (
                                                    <button
                                                        aria-label={`Attach barcode: ${item.product.name}`}
                                                        title="Scan a barcode for this product"
                                                        className="p-2 min-h-12 min-w-12 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors flex items-center justify-center disabled:opacity-50"
                                                        disabled={actionBusy}
                                                        onClick={() => setBarcodeItem(item)}
                                                    >
                                                        <ScanLine size={16} />
                                                    </button>
                                                )}
                                                <button
                                                    aria-label="Archive item"
                                                    title="Archive (soft-delete) this item"
                                                    className="p-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors disabled:opacity-50"
                                                    disabled={actionBusy}
                                                    onClick={() => archiveItem(item)}
                                                >
                                                    <X size={16} />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Edit Pantry Item Modal */}
            {editItem && (
                <EditPantryItemModal
                    item={editItem}
                    rooms={rooms}
                    ingredients={ingredients}
                    checkDBForIngredient={checkDBForIngredient}
                    onClose={() => setEditItem(null)}
                    refreshPantry={fetchPantry}
                />
            )}

            <ConfirmDialog
                open={archiveCandidate !== null}
                title="Archive item?"
                confirmLabel="Archive"
                onConfirm={confirmArchive}
                onCancel={() => setArchiveCandidate(null)}
                loading={actionBusy}
            >
                <p>Archive this item? It can be restored via "Show archived".</p>
            </ConfirmDialog>

            {/* Scan Item / Add Item modal — unmounting releases the camera */}
            {itemModalMode && (
                <ScanModal
                    mode={itemModalMode}
                    onClose={() => setItemModalMode(null)}
                    checkDBForIngredient={checkDBForIngredient}
                    refreshPantry={fetchPantry}
                />
            )}

            {/* Attach-barcode scanner — unmounting releases the camera */}
            {barcodeItem && (
                <AttachBarcodeModal
                    product={barcodeItem.product}
                    onClose={() => setBarcodeItem(null)}
                    refreshPantry={fetchPantry}
                />
            )}
        </div>

    )
}

export default Pantry;
