import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Circle } from 'lucide-react';

import { groceryAPI } from '@/api/groceryAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { productsAPI } from '@/api/productsAPI';
import { storesAPI } from '@/api/storesAPI';
import GroceryAddForm from '@/components/Groceries/GroceryAddForm';
import { formatQty, formatQtyUnit } from '@/lib/format';
import {
    canMove,
    filterGroceryLines,
    groceryLineName,
    MoveDirection,
    planMove,
    sortGroceryLines
} from '@/lib/groceries';
import { GroceryListItem, Ingredient, Product, Store } from '@/types/MealPlanTypes';

// Every tap target on the tab is at least 48 x 48 px (DD-13).
const TAP_TARGET = 'min-h-12 min-w-12';

// How long a check-off stays undoable (U2).
const UNDO_WINDOW_MS = 15_000;

type Catalog = { products: Product[]; ingredients: Ingredient[] };

const errorMessage = (err: unknown, fallback: string): string =>
    err instanceof Error ? err.message : fallback;

// A product line counts containers ("2x"); an ingredient line carries its own
// unit, with the count unit 'ea' displayed as 'x' (F31).
const lineQtyLabel = (line: GroceryListItem): string =>
    line.product_id !== null
        ? `${formatQty(line.qty)}x`
        : formatQtyUnit(formatQty(line.qty), line.unit ?? 'ea');

const Groceries = () => {
    const [lines, setLines] = useState<GroceryListItem[]>([]);
    const [stores, setStores] = useState<Store[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    // True once any load has succeeded: from then on a failed reload keeps the
    // list on screen with the error above it (DD-10) instead of replacing it.
    const [loaded, setLoaded] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    // null = All.
    const [storeFilter, setStoreFilter] = useState<number | null>(null);

    // Products and ingredients, loaded separately from the list (DD-20). null
    // until the first success; a later reload keeps the previous value.
    const [catalog, setCatalog] = useState<Catalog | null>(null);
    // Cleared only by a successful load, so a Retry in flight never re-enables
    // moves on a stale catalog (DD-37).
    const [catalogError, setCatalogError] = useState<string | null>(null);
    // Tab-wide lock while a check-off, Undo or move and its reload run (DD-17).
    const [rowWritePending, setRowWritePending] = useState<boolean>(false);
    // The line whose check-off is in flight, for its icon.
    const [checkingLineId, setCheckingLineId] = useState<number | null>(null);
    const [rowError, setRowError] = useState<{ lineId: number; message: string } | null>(null);
    const [undo, setUndo] = useState<{ lineId: number; name: string } | null>(null);
    const [undoError, setUndoError] = useState<string | null>(null);

    // Only the latest in-flight load may write state (as _Pantry's fetchSeqRef).
    const fetchSeqRef = useRef(0);
    const catalogSeqRef = useRef(0);
    const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // A check-off that resolves after unmount must not arm a new Undo timer.
    const mountedRef = useRef(true);

    const loadList = useCallback(async () => {
        const fetchSeq = ++fetchSeqRef.current;
        try {
            const [items, storeList] = await Promise.all([
                groceryAPI.getGroceryItems(),
                storesAPI.getStores()
            ]);
            if (fetchSeq !== fetchSeqRef.current) return;
            setLines(items);
            setStores(storeList);
            // A filter whose store was deleted resets to All, so it never
            // silently re-applies if that id comes back.
            setStoreFilter(current =>
                current !== null && !storeList.some(store => store.id === current) ? null : current
            );
            setError(null);
            setLoaded(true);
        } catch (err) {
            console.error('Load grocery list error:', err);
            if (fetchSeq !== fetchSeqRef.current) return;
            setError(errorMessage(err, 'Failed to load the grocery list'));
        } finally {
            if (fetchSeq === fetchSeqRef.current) setLoading(false);
        }
    }, []);

    const loadCatalog = useCallback(async () => {
        const fetchSeq = ++catalogSeqRef.current;
        try {
            const [products, ingredients] = await Promise.all([
                productsAPI.getProducts(),
                ingredientsAPI.getIngredients()
            ]);
            if (fetchSeq !== catalogSeqRef.current) return;
            setCatalog({ products, ingredients });
            setCatalogError(null);
        } catch (err) {
            console.error('Load products and ingredients error:', err);
            if (fetchSeq !== catalogSeqRef.current) return;
            setCatalogError(errorMessage(err, 'Failed to load products and ingredients'));
        }
    }, []);

    useEffect(() => {
        loadList();
    }, [loadList]);

    useEffect(() => {
        loadCatalog();
    }, [loadCatalog]);

    const clearUndoTimer = () => {
        if (undoTimerRef.current !== null) {
            clearTimeout(undoTimerRef.current);
            undoTimerRef.current = null;
        }
    };

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            clearUndoTimer();
        };
    }, []);

    const handleCheckOff = async (line: GroceryListItem) => {
        setRowError(null);
        setUndoError(null);
        setRowWritePending(true);
        setCheckingLineId(line.id);
        try {
            try {
                await groceryAPI.updateGroceryItem(line.id, { checked: true });
                // A newer check-off replaces the previous offer and its timer (U3).
                clearUndoTimer();
                if (mountedRef.current) {
                    setUndo({ lineId: line.id, name: groceryLineName(line) });
                    undoTimerRef.current = setTimeout(() => {
                        undoTimerRef.current = null;
                        setUndo(null);
                    }, UNDO_WINDOW_MS);
                }
            } catch (err) {
                console.error('Check off grocery item error:', err);
                setRowError({ lineId: line.id, message: errorMessage(err, 'Failed to check off the item') });
            }
            // Reloaded on failure too, so the row reflects the server (DD-33).
            await loadList();
        } finally {
            setCheckingLineId(null);
            setRowWritePending(false);
        }
    };

    const handleUndo = async () => {
        if (!undo) return;
        setRowError(null);
        setRowWritePending(true);
        try {
            try {
                await groceryAPI.updateGroceryItem(undo.lineId, { checked: false });
            } catch (err) {
                console.error('Undo check-off error:', err);
                setUndoError(errorMessage(err, 'Failed to undo'));
            }
            // Either way the offer ends (U3).
            clearUndoTimer();
            setUndo(null);
            await loadList();
        } finally {
            setRowWritePending(false);
        }
    };

    const handleMove = async (sorted: GroceryListItem[], line: GroceryListItem, direction: MoveDirection) => {
        // The button is disabled then anyway; the guard narrows the type.
        if (catalog === null || catalogError !== null) return;
        const updates = planMove(sorted, line.id, direction, stores, catalog.products);
        if (!updates) return;
        setRowError(null);
        setRowWritePending(true);
        try {
            const results = await Promise.allSettled(
                updates.map(update => productsAPI.updateProduct(update.productId, { storeOrder: update.storeOrder }))
            );
            const rejected = results.find(result => result.status === 'rejected');
            if (rejected) {
                console.error('Move grocery item error:', rejected.reason);
                setRowError({ lineId: line.id, message: errorMessage(rejected.reason, 'Failed to move the item') });
            }
            // Both reloads, so the next move renumbers from post-move storeOrder
            // values and a partial renumber is reconciled (DD-31, DD-37).
            await Promise.allSettled([loadList(), loadCatalog()]);
        } finally {
            setRowWritePending(false);
        }
    };

    const selectStoreFilter = (storeId: number | null) => {
        setRowError(null);
        setStoreFilter(storeId);
    };

    const retryInitialLoad = () => {
        setError(null);
        setLoading(true);
        loadList();
    };

    if (!loaded) {
        if (loading) return <p>Loading...</p>;
        return (
            <div className="flex flex-col items-start gap-2">
                <p role="alert" className="text-red-400">Error: {error}</p>
                <button
                    type="button"
                    className={`${TAP_TARGET} px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700`}
                    onClick={retryInitialLoad}
                >
                    Retry
                </button>
            </div>
        );
    }

    const storesById = new Map(stores.map(store => [store.id, store]));
    // Guards the render between a reload and the filter reset in loadList.
    const activeFilter = storeFilter !== null && storesById.has(storeFilter) ? storeFilter : null;
    const sortedLines = sortGroceryLines(lines, stores);
    const visibleLines = filterGroceryLines(sortedLines, activeFilter, stores);
    const movesEnabled = catalog !== null && catalogError === null && !rowWritePending;

    const renderMoveButton = (line: GroceryListItem, name: string, direction: MoveDirection) => {
        const enabled = movesEnabled
            && canMove(sortedLines, line.id, direction, stores, catalog.products);
        const Icon = direction === 'up' ? ChevronUp : ChevronDown;
        return (
            <button
                type="button"
                aria-label={`Move ${name} ${direction}`}
                disabled={!enabled}
                className={`${TAP_TARGET} flex items-center justify-center rounded-lg hover:bg-gray-700 disabled:opacity-40 disabled:hover:bg-transparent`}
                onClick={() => handleMove(sortedLines, line, direction)}
            >
                <Icon size={20} />
            </button>
        );
    };

    const renderEmptyState = () => {
        // A non-empty list only filters down to nothing under a store filter.
        if (lines.length === 0 || activeFilter === null) {
            return <p className="text-gray-400">No grocery items yet.</p>;
        }
        return <p className="text-gray-400">Nothing for {storesById.get(activeFilter)?.name} on the list.</p>;
    };

    const renderChip = (label: string, storeId: number | null) => {
        const pressed = activeFilter === storeId;
        return (
            <button
                key={storeId ?? 'all'}
                type="button"
                aria-pressed={pressed}
                className={`${TAP_TARGET} px-4 rounded-full ${pressed ? 'bg-indigo-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                onClick={() => selectStoreFilter(storeId)}
            >
                {label}
            </button>
        );
    };

    return (
        <div className="h-full flex flex-col overflow-hidden">
            <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-bold">Grocery List</h2>
            </div>

            {error && <p role="alert" className="text-red-400 mb-2">Error: {error}</p>}

            {/* Always mounted, so screen readers announce changes (U8). */}
            <div role="status" className="mb-2">
                {undoError && <p className="text-red-400">Couldn't undo: {undoError}</p>}
                {undo && (
                    <div className="flex items-center gap-2">
                        <span className="flex-grow min-w-0 [overflow-wrap:anywhere]">Checked off {undo.name}</span>
                        <button
                            type="button"
                            disabled={rowWritePending}
                            className={`${TAP_TARGET} px-4 rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-40`}
                            onClick={handleUndo}
                        >
                            Undo
                        </button>
                    </div>
                )}
            </div>

            {/* The add form needs both the list (to hide listed items) and the
                catalog; a catalog failure shows its Retry here instead (DD-20, U8). */}
            {!loading && catalog !== null && catalogError === null && (
                <GroceryAddForm
                    products={catalog.products}
                    ingredients={catalog.ingredients}
                    lines={lines}
                    onAdded={loadList}
                />
            )}

            {catalogError !== null && (
                <div className="flex items-center gap-2 mb-2">
                    <p className="text-red-400">Couldn't load products and ingredients.</p>
                    <button
                        type="button"
                        className={`${TAP_TARGET} px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700`}
                        onClick={loadCatalog}
                    >
                        Retry
                    </button>
                </div>
            )}

            <div role="group" aria-label="Filter by store" className="flex flex-wrap gap-2 mb-4">
                {renderChip('All', null)}
                {stores.map(store => renderChip(store.name, store.id))}
            </div>

            <div className="flex-grow min-h-0 overflow-y-auto">
                {visibleLines.length === 0 ? renderEmptyState() : (
                    <ul aria-label="Grocery items" className="flex flex-col gap-2">
                        {visibleLines.map(line => {
                            const store = line.product?.store_id != null
                                ? storesById.get(line.product.store_id)
                                : undefined;
                            const name = groceryLineName(line);
                            const CheckIcon = checkingLineId === line.id ? CheckCircle2 : Circle;
                            return (
                                <li key={line.id} className="flex flex-col gap-1 p-3 rounded-lg bg-gray-800">
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            aria-label={`Check off ${name}`}
                                            disabled={rowWritePending}
                                            className={`${TAP_TARGET} flex items-center justify-center rounded-lg hover:bg-gray-700 disabled:opacity-40 disabled:hover:bg-transparent`}
                                            onClick={() => handleCheckOff(line)}
                                        >
                                            <CheckIcon size={20} />
                                        </button>
                                        <span className="flex-grow min-w-0 [overflow-wrap:anywhere]">
                                            {name}
                                        </span>
                                        {store && (
                                            <span
                                                data-store-pill
                                                className="px-2 py-0.5 rounded-full text-xs"
                                                style={{ backgroundColor: store.color }}
                                            >
                                                {store.name}
                                            </span>
                                        )}
                                        <span className="text-gray-300 whitespace-nowrap">{lineQtyLabel(line)}</span>
                                        {store && renderMoveButton(line, name, 'up')}
                                        {store && renderMoveButton(line, name, 'down')}
                                    </div>
                                    {rowError?.lineId === line.id && (
                                        <p className="text-red-400 text-sm">Error: {rowError.message}</p>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
};

export default Groceries;
