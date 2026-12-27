import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Circle, X } from 'lucide-react';

import { groceryAPI } from '@/api/groceryAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { productsAPI } from '@/api/productsAPI';
import { storesAPI } from '@/api/storesAPI';
import GroceryAddForm from '@/components/Groceries/GroceryAddForm';
import RestockDialog, { CreateAndStockResult } from '@/components/Groceries/RestockDialog';
import { ProductCreatePayload } from '@/components/Pantry/ScanModal/ProductCreateForm';
import { formatQty, formatQtyUnit } from '@/lib/format';
import {
    canMove,
    filterGroceryLines,
    groceryLineName,
    MoveDirection,
    planMove,
    sortGroceryLines
} from '@/lib/groceries';
import { ingredientOptionLabel } from '@/lib/ingredients';
import { productLabel } from '@/lib/products';
import {
    GroceryGenerateResult,
    GroceryListItem,
    GroceryManualConflict,
    Ingredient,
    Product,
    Store
} from '@/types/MealPlanTypes';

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

// A conflict's quantity: containers for a product, the line's unit otherwise.
const conflictQtyLabel = (conflict: GroceryManualConflict, qty: number): string =>
    conflict.product_id !== null
        ? `${formatQty(qty)}x`
        : formatQtyUnit(formatQty(qty), conflict.unit ?? 'ea');

type GroceriesProps = {
    // The last planner "Generate grocery list" result, shown until dismissed (DD-3).
    generateResult: GroceryGenerateResult | null;
    onDismissGenerateResult: () => void;
};

const Groceries = ({ generateResult, onDismissGenerateResult }: GroceriesProps) => {
    const [lines, setLines] = useState<GroceryListItem[]>([]);
    const [stores, setStores] = useState<Store[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    // True once any load has succeeded: from then on a failed reload keeps the
    // list on screen with the error above it (DD-10) instead of replacing it.
    const [loaded, setLoaded] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    // Set once the first loadList / loadCatalog attempt has settled (success or
    // failure) and never reset, so the generate notices wait for the data their
    // names come from and a later reload or Retry never hides them (DD-34).
    const [listSettled, setListSettled] = useState<boolean>(false);
    const [catalogSettled, setCatalogSettled] = useState<boolean>(false);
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
    // restocked: the check-off added stock to the pantry (DD-8).
    const [undo, setUndo] = useState<{ lineId: number; name: string; restocked: boolean } | null>(null);
    const [undoError, setUndoError] = useState<string | null>(null);
    // The ingredient line whose check-off dialog is open (DD-1), and the
    // error of its last action.
    const [restockLine, setRestockLine] = useState<GroceryListItem | null>(null);
    const [dialogError, setDialogError] = useState<string | null>(null);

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
            if (fetchSeq === fetchSeqRef.current) {
                setLoading(false);
                setListSettled(true);
            }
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
        } finally {
            if (fetchSeq === catalogSeqRef.current) setCatalogSettled(true);
        }
    }, []);

    useEffect(() => {
        loadList();
    }, [loadList]);

    useEffect(() => {
        loadCatalog();
    }, [loadCatalog]);

    // A new generate result while mounted reloads the list, so the lines it
    // wrote show up (DD-39). The mount effect already loads, so a result present
    // at mount is skipped; a dismiss (null) loads nothing. The catalog is not
    // reloaded: generate never changes storeOrder.
    const prevGenerateResultRef = useRef(generateResult);
    useEffect(() => {
        if (generateResult === prevGenerateResultRef.current) return;
        prevGenerateResultRef.current = generateResult;
        if (generateResult !== null) loadList();
    }, [generateResult, loadList]);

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

    // Checks a line off; a product line restocks its own Product, an ingredient
    // line the one in `restock` (F14). Returns the error message, or null on
    // success; the caller shows it beside the row or in the dialog.
    const handleCheckOff = async (
        line: GroceryListItem,
        restock?: { productId: number; qty: number }
    ): Promise<string | null> => {
        setRowError(null);
        setUndoError(null);
        setRowWritePending(true);
        setCheckingLineId(line.id);
        let failure: string | null = null;
        try {
            try {
                await groceryAPI.updateGroceryItem(line.id, {
                    checked: true,
                    ...(restock && { restock_product_id: restock.productId, restockQty: restock.qty })
                });
                // A newer check-off replaces the previous offer and its timer (U3).
                clearUndoTimer();
                if (mountedRef.current) {
                    setUndo({
                        lineId: line.id,
                        name: groceryLineName(line),
                        restocked: line.product_id !== null || restock !== undefined
                    });
                    undoTimerRef.current = setTimeout(() => {
                        undoTimerRef.current = null;
                        setUndo(null);
                    }, UNDO_WINDOW_MS);
                }
            } catch (err) {
                console.error('Check off grocery item error:', err);
                failure = errorMessage(err, 'Failed to check off the item');
            }
            // Reloaded on failure too, so the row reflects the server (DD-33).
            await loadList();
        } finally {
            setCheckingLineId(null);
            setRowWritePending(false);
        }
        return failure;
    };

    // A product line checks off at once; an ingredient line opens the dialog,
    // whatever the catalog state.
    const handleRowCheckOff = async (line: GroceryListItem) => {
        if (line.product_id === null) {
            setDialogError(null);
            setRestockLine(line);
            return;
        }
        const message = await handleCheckOff(line);
        if (message) setRowError({ lineId: line.id, message });
    };

    // A dialog action's check-off: an error keeps the dialog open with it.
    const checkOffFromDialog = async (
        line: GroceryListItem,
        restock?: { productId: number; qty: number }
    ): Promise<void> => {
        setDialogError(null);
        const message = await handleCheckOff(line, restock);
        if (message) setDialogError(message);
        else setRestockLine(null);
    };

    const createAndStock = async (
        line: GroceryListItem,
        payload: ProductCreatePayload,
        qty: number
    ): Promise<CreateAndStockResult> => {
        setDialogError(null);
        setRowWritePending(true);
        try {
            let created: Product;
            try {
                created = await productsAPI.createProduct({
                    name: payload.name,
                    brand: payload.brand || undefined,
                    description: payload.description || undefined,
                    containerSize: payload.containerSize,
                    containerUnit: payload.containerUnit,
                    ingredient_id: line.ingredient_id,
                    ...(payload.store_id !== null && { store_id: payload.store_id })
                });
            } catch (err) {
                console.error('Create product error:', err);
                setDialogError(`Could not create product: ${errorMessage(err, 'unknown error')}`);
                return 'create-failed';
            }
            await loadCatalog();
            const message = await handleCheckOff(line, { productId: created.id, qty });
            if (message) {
                setDialogError(`Product was created; check-off failed: ${message}`);
                return 'created-failed';
            }
            setRestockLine(null);
            return 'ok';
        } finally {
            setRowWritePending(false);
        }
    };

    // Stable, so the dialog's Escape listener is not re-bound on every render.
    const closeRestockDialog = useCallback(() => setRestockLine(null), []);
    // The create form's store select lists stores by name (as _ScanModal's).
    const storesByName = useMemo(
        () => [...stores].sort((first, second) => first.name.localeCompare(second.name)),
        [stores]
    );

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

    const renderGenerateNotices = () => {
        if (generateResult === null || !listSettled || !catalogSettled) return null;
        const linesById = new Map(lines.map(line => [line.id, line]));
        const products = catalog?.products ?? [];
        const ingredients = catalog?.ingredients ?? [];
        const conflictName = (conflict: GroceryManualConflict): string => {
            const line = linesById.get(conflict.grocery_item_id);
            if (line) return groceryLineName(line);
            const product = products.find(candidate => candidate.id === conflict.product_id);
            if (product) return productLabel(product);
            const ingredient = ingredients.find(candidate => candidate.id === conflict.ingredient_id);
            if (ingredient) return ingredientOptionLabel(ingredient);
            return `Item #${conflict.grocery_item_id}`;
        };
        const ingredientName = (ingredientId: number): string => {
            const ingredient = ingredients.find(candidate => candidate.id === ingredientId);
            return ingredient ? ingredientOptionLabel(ingredient) : `Ingredient #${ingredientId}`;
        };
        // Every reset id is one of the lines this run wrote, so name it from there.
        const writtenById = new Map(generateResult.lines.map(line => [line.id, line]));
        const resetNames = [...new Set(generateResult.reset)].map(lineId => {
            const line = writtenById.get(lineId);
            return line ? groceryLineName(line) : `Item #${lineId}`;
        });
        const writtenCount = generateResult.lines.length;
        return (
            <section
                aria-label="Grocery list generated"
                className="flex items-start gap-2 p-3 mb-2 rounded-lg bg-gray-800"
            >
                <div className="flex-grow min-w-0 flex flex-col gap-1 [overflow-wrap:anywhere]">
                    {generateResult.sufficient && <p>Nothing to buy for this week.</p>}
                    {writtenCount > 0 && (
                        <p>
                            Grocery list updated: {writtenCount} {writtenCount === 1 ? 'line' : 'lines'} added or updated.
                        </p>
                    )}
                    {generateResult.manualConflicts.map(conflict => (
                        <p key={`conflict-${conflict.grocery_item_id}`}>
                            {conflictName(conflict)}: you set {conflictQtyLabel(conflict, conflict.qty)}, the plan
                            needs {conflictQtyLabel(conflict, conflict.neededQty)}
                        </p>
                    ))}
                    {generateResult.unresolved.map((entry, index) => (
                        <p key={`unresolved-${index}`}>{ingredientName(entry.ingredient_id)}: {entry.reason}</p>
                    ))}
                    {resetNames.length > 0 && <p>Back on the list: {resetNames.join(', ')}</p>}
                </div>
                <button
                    type="button"
                    className={`${TAP_TARGET} shrink-0 flex items-center justify-center gap-1 px-2 rounded-lg hover:bg-gray-700`}
                    onClick={onDismissGenerateResult}
                >
                    <X size={20} aria-hidden="true" />
                    Dismiss
                </button>
            </section>
        );
    };

    if (!loaded) {
        // The notices still show over a failed first load (DD-34: success or failure).
        if (loading) return <>{renderGenerateNotices()}<p>Loading...</p></>;
        return (
            <div className="flex flex-col items-start gap-2">
                {renderGenerateNotices()}
                <p role="alert" className="text-red-400">Error: {error}</p>
                <button
                    type="button"
                    className={`${TAP_TARGET} shrink-0 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700`}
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
                className={`${TAP_TARGET} px-4 max-w-full rounded-full [overflow-wrap:anywhere] ${pressed ? 'bg-indigo-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                onClick={() => selectStoreFilter(storeId)}
            >
                {label}
            </button>
        );
    };

    return (
        <div className="h-full flex flex-col overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-bold">Grocery List</h2>
            </div>

            {renderGenerateNotices()}

            {error && <p role="alert" className="text-red-400 mb-2">Error: {error}</p>}

            {/* Always mounted, so screen readers announce changes (U8). */}
            <div role="status" className="sticky top-0 z-[1] mb-2 bg-gray-900">
                {undoError && <p className="text-red-400">Couldn't undo: {undoError}</p>}
                {undo && (
                    <div className="flex items-center gap-2">
                        <span className="flex-grow min-w-0 [overflow-wrap:anywhere]">
                            Checked off {undo.name}{undo.restocked ? ' · added to pantry' : ''}
                        </span>
                        <button
                            type="button"
                            disabled={rowWritePending}
                            className={`${TAP_TARGET} shrink-0 px-4 rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-40`}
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
                        className={`${TAP_TARGET} shrink-0 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700`}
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

            <div className="shrink-0 lg:flex-1 lg:min-h-48 lg:overflow-y-auto">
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
                                            onClick={() => handleRowCheckOff(line)}
                                        >
                                            <CheckIcon size={20} />
                                        </button>
                                        {/* The name keeps a readable width; the rest wraps under it. */}
                                        <div className="flex-1 min-w-0 flex flex-wrap items-center justify-end gap-2">
                                            <span className="flex-1 min-w-40 [overflow-wrap:anywhere]">
                                                {name}
                                            </span>
                                            {store && (
                                                <span
                                                    data-store-pill
                                                    className="min-w-0 px-2 py-0.5 rounded-xl text-xs [overflow-wrap:anywhere]"
                                                    style={{ backgroundColor: store.color }}
                                                >
                                                    {store.name}
                                                </span>
                                            )}
                                            <span className="text-gray-300 whitespace-nowrap">{lineQtyLabel(line)}</span>
                                            {store && (
                                                <div className="flex gap-2">
                                                    {renderMoveButton(line, name, 'up')}
                                                    {renderMoveButton(line, name, 'down')}
                                                </div>
                                            )}
                                        </div>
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

            {restockLine !== null && (
                <RestockDialog
                    line={restockLine}
                    products={catalog?.products ?? []}
                    stores={storesByName}
                    catalogLoading={catalog === null && catalogError === null}
                    catalogFailed={catalogError !== null}
                    onRetryCatalog={loadCatalog}
                    pending={rowWritePending}
                    error={dialogError}
                    onStock={(productId, qty) => checkOffFromDialog(restockLine, { productId, qty })}
                    onCreateAndStock={(payload, qty) => createAndStock(restockLine, payload, qty)}
                    onCheckOffOnly={() => checkOffFromDialog(restockLine)}
                    onCancel={closeRestockDialog}
                />
            )}
        </div>
    );
};

export default Groceries;
