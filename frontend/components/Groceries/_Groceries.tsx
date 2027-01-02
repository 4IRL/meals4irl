import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Circle, Pencil, Trash2, X } from 'lucide-react';

import { APIError } from '@/api/baseAPI';
import { groceryAPI } from '@/api/groceryAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { productsAPI } from '@/api/productsAPI';
import { storesAPI } from '@/api/storesAPI';
import GroceryAddForm from '@/components/Groceries/GroceryAddForm';
import GroceryQtyForm from '@/components/Groceries/GroceryQtyForm';
import NoticeList from '@/components/Groceries/NoticeList';
import RestockDialog, { CreateAndStockResult } from '@/components/Groceries/RestockDialog';
import { ProductCreatePayload } from '@/components/Pantry/ScanModal/ProductCreateForm';
import { formatQty, formatQtyUnit } from '@/lib/format';
import {
    canMove,
    filterGroceryLines,
    groceryLineName,
    isLineFor,
    MoveDirection,
    planMove,
    sortGroceryLines,
    substitutesText
} from '@/lib/groceries';
import { ingredientOptionLabel } from '@/lib/ingredients';
import { productLabel } from '@/lib/products';
import { addDays, addWeeks, formatDateRange, fromDateKey, startOfWeek } from '@/lib/weeks';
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

// How long a check-off or a delete stays undoable (U2).
const UNDO_WINDOW_MS = 15_000;

type Catalog = { products: Product[]; ingredients: Ingredient[] };

// The last action's Undo offer. A check-off is undone by a PUT; a delete has
// sent nothing yet, so its Undo only shows the line again (F34).
type UndoOffer =
    // restocked: the check-off added stock to the pantry (DD-8).
    | { kind: 'check-off'; lineId: number; name: string; restocked: boolean }
    | { kind: 'delete'; lineId: number; name: string };

const undoOfferText = (offer: UndoOffer): string =>
    offer.kind === 'delete'
        ? `Deleted ${offer.name}`
        : `Checked off ${offer.name}${offer.restocked ? ' · added to pantry' : ''}`;

const qtyButtonId = (lineId: number): string => `grocery-qty-button-${lineId}`;

const errorMessage = (err: unknown, fallback: string): string =>
    err instanceof Error ? err.message : fallback;

// A product line counts containers ("2x"); an ingredient line carries its own
// unit, with the count unit 'ea' displayed as 'x' (F31).
const lineQtyLabel = (line: GroceryListItem, qty = line.qty): string =>
    line.product_id !== null
        ? `${formatQty(qty)}x`
        : formatQtyUnit(formatQty(qty), line.unit ?? 'ea');

// An action on a line another device or a generate took off the list. Its row
// is gone after the reload, so the status region says it.
const goneMessage = (err: unknown, line: GroceryListItem): string | null =>
    err instanceof APIError && err.status === 404 ? `${groceryLineName(line)} is no longer on the list.` : null;

// A conflict's quantity: containers for a product, the line's unit otherwise.
const conflictQtyLabel = (conflict: GroceryManualConflict, qty: number): string =>
    conflict.product_id !== null
        ? `${formatQty(qty)}x`
        : formatQtyUnit(formatQty(qty), conflict.unit ?? 'ea');

// Generate results whose notice already took the focus, so coming back to the tab does not take it again.
const focusedResults = new WeakSet<GroceryGenerateResult>();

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
    // Tab-wide lock while a check-off, Undo, move, delete or qty save and its
    // reload run (DD-17). A count, since a delete whose Undo window closes can
    // overlap another action.
    const [pendingWrites, setPendingWrites] = useState<number>(0);
    const rowWritePending = pendingWrites > 0;
    // The line whose check-off is in flight, for its icon.
    const [checkingLineId, setCheckingLineId] = useState<number | null>(null);
    const [rowError, setRowError] = useState<{ lineId: number; message: string } | null>(null);
    const [undo, setUndo] = useState<UndoOffer | null>(null);
    // A failed Undo or delete, shown in the status region.
    const [statusError, setStatusError] = useState<string | null>(null);
    // Deleted lines whose DELETE is waiting or in flight: kept out of view
    // whatever a reload returns (F34).
    const [hiddenLineIds, setHiddenLineIds] = useState<number[]>([]);
    // The line whose quantity editor is open.
    const [qtyEditLineId, setQtyEditLineId] = useState<number | null>(null);
    // The ingredient line whose check-off dialog is open (DD-1), and the
    // error of its last action.
    const [restockLine, setRestockLine] = useState<GroceryListItem | null>(null);
    const [dialogError, setDialogError] = useState<string | null>(null);
    // The dialog's own action is in flight. Separate from the row lock, so
    // another line's delayed DELETE never disables a field being typed in.
    const [dialogPending, setDialogPending] = useState<boolean>(false);

    // Only the latest in-flight load may write state (as _Pantry's fetchSeqRef).
    const fetchSeqRef = useRef(0);
    const noticeRef = useRef<HTMLElement>(null);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const catalogSeqRef = useRef(0);
    const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // A check-off that resolves after unmount must not arm a new Undo timer.
    const mountedRef = useRef(true);
    // The deleted line whose DELETE waits for its Undo window. Whoever takes it
    // out of the ref decides its fate, so it is never sent twice or after Undo.
    const pendingDeleteRef = useRef<GroceryListItem | null>(null);
    // Settles once every DELETE sent so far has.
    const deletesSettledRef = useRef<Promise<unknown>>(Promise.resolve());
    // The line whose qty button takes focus once the lock lifts (U9).
    const focusQtyButtonRef = useRef<number | null>(null);

    const beginWrite = useCallback(() => setPendingWrites(count => count + 1), []);
    const endWrite = useCallback(() => setPendingWrites(count => count - 1), []);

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

    // Generate leaves the planner, and with it the focused button. The notice takes
    // the focus, which also reads it out, unless the user is already elsewhere.
    useEffect(() => {
        if (generateResult === null || noticeRef.current === null || focusedResults.has(generateResult)) return;
        focusedResults.add(generateResult);
        if (document.activeElement === document.body) noticeRef.current.focus();
    }, [generateResult, listSettled, catalogSettled, loaded]);

    const clearUndoTimer = useCallback(() => {
        if (undoTimerRef.current !== null) {
            clearTimeout(undoTimerRef.current);
            undoTimerRef.current = null;
        }
    }, []);

    const takePendingDelete = useCallback((): GroceryListItem | null => {
        const line = pendingDeleteRef.current;
        pendingDeleteRef.current = null;
        return line;
    }, []);

    // Sends a deleted line's DELETE and reloads; a failure brings the line back.
    const sendDelete = useCallback((line: GroceryListItem): Promise<void> => {
        const send = async () => {
            beginWrite();
            try {
                let failure: string | null = null;
                try {
                    await groceryAPI.deleteGroceryItem(line.id);
                } catch (err) {
                    // A 404 means the line is already gone, as asked.
                    if (!(err instanceof APIError && err.status === 404)) {
                        console.error('Delete grocery item error:', err);
                        failure = errorMessage(err, 'unknown error');
                    }
                }
                if (!mountedRef.current) return;
                if (failure !== null) setStatusError(`Couldn't delete ${groceryLineName(line)}: ${failure}`);
                // Dropped here too, in case the reload fails; un-hidden either
                // way, since SQLite may give a later line the same id.
                else setLines(current => current.filter(candidate => candidate.id !== line.id));
                setHiddenLineIds(current => current.filter(lineId => lineId !== line.id));
                await loadList();
            } finally {
                endWrite();
            }
        };
        const sent = send();
        deletesSettledRef.current = Promise.all([deletesSettledRef.current, sent]);
        return sent;
    }, [beginWrite, endWrite, loadList]);

    // Ends a waiting delete's Undo window now; does nothing without one.
    const flushPendingDelete = useCallback(() => {
        const line = takePendingDelete();
        if (line === null) return;
        clearUndoTimer();
        setUndo(null);
        void sendDelete(line);
    }, [clearUndoTimer, sendDelete, takePendingDelete]);

    // Replaces the previous offer and its timer (U3). The caller first takes
    // any delete the previous offer was holding back.
    const offerUndo = (offer: UndoOffer) => {
        clearUndoTimer();
        setUndo(offer);
        undoTimerRef.current = setTimeout(() => {
            undoTimerRef.current = null;
            setUndo(null);
            flushPendingDelete();
        }, UNDO_WINDOW_MS);
    };

    // Leaving the tab ends the Undo offer, so a waiting delete is sent.
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            clearUndoTimer();
            flushPendingDelete();
        };
    }, [clearUndoTimer, flushPendingDelete]);

    // So does hiding or closing the page, which may never come back.
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') flushPendingDelete();
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('pagehide', flushPendingDelete);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('pagehide', flushPendingDelete);
        };
    }, [flushPendingDelete]);

    // Closing the qty editor returns focus to the button that opened it, which
    // is disabled until the lock lifts.
    useEffect(() => {
        if (rowWritePending || focusQtyButtonRef.current === null) return;
        document.getElementById(qtyButtonId(focusQtyButtonRef.current))?.focus();
        focusQtyButtonRef.current = null;
    }, [rowWritePending, qtyEditLineId]);

    // Unless the user has moved on meanwhile: any new input drops that focus.
    // Captured on window, so the key that closes the editor is seen before it
    // asks for the focus.
    useEffect(() => {
        const dropFocus = () => { focusQtyButtonRef.current = null; };
        const events = ['pointerdown', 'keydown', 'focusin'] as const;
        events.forEach(name => window.addEventListener(name, dropFocus, true));
        return () => events.forEach(name => window.removeEventListener(name, dropFocus, true));
    }, []);

    // Checks a line off; a product line restocks its own Product, an ingredient
    // line the one in `restock` (F14). Returns the error message, or null on
    // success; the caller shows it beside the row or in the dialog.
    const handleCheckOff = async (
        line: GroceryListItem,
        restock?: { productId: number; qty: number }
    ): Promise<string | null> => {
        setRowError(null);
        setStatusError(null);
        beginWrite();
        setCheckingLineId(line.id);
        let failure: string | null = null;
        let replacedDelete: GroceryListItem | null = null;
        try {
            try {
                await groceryAPI.updateGroceryItem(line.id, {
                    checked: true,
                    ...(restock && { restock_product_id: restock.productId, restockQty: restock.qty })
                });
                if (mountedRef.current) {
                    replacedDelete = takePendingDelete();
                    offerUndo({
                        kind: 'check-off',
                        lineId: line.id,
                        name: groceryLineName(line),
                        restocked: line.product_id !== null || restock !== undefined
                    });
                }
            } catch (err) {
                console.error('Check off grocery item error:', err);
                const gone = goneMessage(err, line);
                if (gone !== null) setStatusError(gone);
                failure = gone ?? errorMessage(err, 'Failed to check off the item');
            }
            // Reloaded on failure too, so the row reflects the server (DD-33);
            // sendDelete reloads by itself.
            if (replacedDelete !== null) await sendDelete(replacedDelete);
            else await loadList();
        } finally {
            setCheckingLineId(null);
            endWrite();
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
        setDialogPending(true);
        const message = await handleCheckOff(line, restock);
        setDialogPending(false);
        if (message) setDialogError(message);
        else setRestockLine(null);
    };

    const createAndStock = async (
        line: GroceryListItem,
        payload: ProductCreatePayload,
        qty: number
    ): Promise<CreateAndStockResult> => {
        setDialogError(null);
        setDialogPending(true);
        beginWrite();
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
            setDialogPending(false);
            endWrite();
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
        if (undo.kind === 'delete') {
            // A tap can land after the window closed but before the re-render:
            // that DELETE is already sent, so the line stays hidden.
            if (pendingDeleteRef.current?.id !== undo.lineId) return;
            // Nothing was sent, so the line just comes back as it was.
            takePendingDelete();
            clearUndoTimer();
            setUndo(null);
            setHiddenLineIds(current => current.filter(lineId => lineId !== undo.lineId));
            return;
        }
        beginWrite();
        try {
            try {
                await groceryAPI.updateGroceryItem(undo.lineId, { checked: false });
            } catch (err) {
                console.error('Undo check-off error:', err);
                setStatusError(`Couldn't undo: ${errorMessage(err, 'Failed to undo')}`);
            }
            // Either way the offer ends (U3).
            clearUndoTimer();
            setUndo(null);
            await loadList();
        } finally {
            endWrite();
        }
    };

    // Hides the line at once; its DELETE waits for the Undo window (F34).
    const handleDelete = (line: GroceryListItem) => {
        setRowError(null);
        setStatusError(null);
        const replacedDelete = takePendingDelete();
        pendingDeleteRef.current = line;
        setHiddenLineIds(current => [...current, line.id]);
        setQtyEditLineId(current => (current === line.id ? null : current));
        offerUndo({ kind: 'delete', lineId: line.id, name: groceryLineName(line) });
        if (replacedDelete !== null) void sendDelete(replacedDelete);
    };

    // A re-add of the deleted item must reach the server after the DELETE, or
    // the DELETE would remove the re-added line.
    const settleDeletes = async () => {
        flushPendingDelete();
        await deletesSettledRef.current;
    };

    const closeQtyEdit = (lineId: number) => {
        focusQtyButtonRef.current = lineId;
        setQtyEditLineId(null);
    };

    // Sends qty alone: never `unit`, and never `checked`, which would restock
    // (F14). Returns the error message, or null on success.
    const handleSaveQty = async (line: GroceryListItem, qty: number): Promise<string | null> => {
        setRowError(null);
        setStatusError(null);
        // Asked for before the request, so input during it drops the focus.
        focusQtyButtonRef.current = line.id;
        beginWrite();
        try {
            let failure: string | null = null;
            try {
                await groceryAPI.updateGroceryItem(line.id, { qty });
            } catch (err) {
                console.error('Update grocery quantity error:', err);
                const gone = goneMessage(err, line);
                if (gone !== null) setStatusError(gone);
                failure = gone ?? errorMessage(err, 'Failed to save the quantity');
            }
            await loadList();
            if (failure === null) setQtyEditLineId(null);
            else focusQtyButtonRef.current = null;
            return failure;
        } finally {
            endWrite();
        }
    };

    const handleMove = async (sorted: GroceryListItem[], line: GroceryListItem, direction: MoveDirection) => {
        // The button is disabled then anyway; the guard narrows the type.
        if (catalog === null || catalogError !== null) return;
        const updates = planMove(sorted, line.id, direction, stores, catalog.products);
        if (!updates) return;
        setRowError(null);
        beginWrite();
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
            endWrite();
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

    const listedLines = lines.filter(line => !hiddenLineIds.includes(line.id));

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
        const [from, to, today] = [fromDateKey(generateResult.coversFrom), fromDateKey(generateResult.coversTo), new Date()];
        // Meals before the generated week were counted too: said in words, since the user did not ask for them.
        const earlier = from >= addDays(to, -6) ? ''
            : from < addWeeks(startOfWeek(today), 1) ? ', including what is left of this week'
            : ', including meals planned before that week';
        const meals = `the meals of ${formatDateRange(from, to, today)}${earlier}`;
        const listedIds = new Set(listedLines.map(line => line.id));
        // Only those still there: the user may take one off while reading this.
        const notNeeded = generateResult.notNeeded.filter(line => !loaded || listedIds.has(line.id));
        // Likewise: advice on what to buy is of no use once the ingredient is off the list.
        const substitutes = (generateResult.substitutes ?? []).filter(({ ingredient }) =>
            !loaded || listedLines.some(line => isLineFor(line, ingredient.id))
        );
        return (
            <section
                ref={noticeRef}
                tabIndex={-1}
                aria-label="Grocery list generated"
                aria-describedby="grocery-notice-text"
                className="shrink-0 flex flex-wrap items-start justify-end gap-2 p-3 mb-2 rounded-lg bg-gray-800 outline-none"
            >
                {/* Dismiss wraps below the text when that would get narrow. */}
                <div id="grocery-notice-text" className="flex-1 basis-48 min-w-0 flex flex-col gap-1 [overflow-wrap:anywhere]">
                    {generateResult.sufficient ? (
                        <p>
                            {loaded && listedLines.length === 0 ? 'Nothing to buy' : 'Nothing more to add'} for {meals}.
                        </p>
                    ) : (
                        <p>For {meals}:</p>
                    )}
                    {writtenCount > 0 && (
                        <p>
                            Grocery list updated: {writtenCount} {writtenCount === 1 ? 'line' : 'lines'} added or updated.
                        </p>
                    )}
                    <NoticeList
                        sentences
                        label="You have a substitute at home"
                        items={substitutes.map(substitutesText)}
                    />
                    <NoticeList
                        label="Taken off, no longer needed"
                        items={generateResult.removed.map(line => `${groceryLineName(line)} (${lineQtyLabel(line)})`)}
                    />
                    <NoticeList
                        label="Lowered"
                        items={generateResult.lowered.map(({ line, previousQty }) =>
                            `${groceryLineName(line)} from ${lineQtyLabel(line, previousQty)} to ${lineQtyLabel(line)}`
                        )}
                    />
                    <NoticeList
                        label="No planned meal needs these, but you added or changed them, so they stay"
                        items={notNeeded.map(line => `${groceryLineName(line)} (${lineQtyLabel(line)})`)}
                    />
                    {generateResult.manualConflicts.map(conflict => (
                        <p key={`conflict-${conflict.grocery_item_id}`}>
                            {conflictName(conflict)}: you set {conflictQtyLabel(conflict, conflict.qty)}, the plan
                            needs {conflictQtyLabel(conflict, conflict.neededQty)}
                        </p>
                    ))}
                    {generateResult.unresolved.map((entry, index) => (
                        <p key={`unresolved-${index}`}>{ingredientName(entry.ingredient_id)}: {entry.reason}</p>
                    ))}
                    <NoticeList label="Back on the list" items={resetNames} />
                </div>
                <button
                    type="button"
                    className={`${TAP_TARGET} shrink-0 flex items-center justify-center gap-1 px-2 rounded-lg hover:bg-gray-700`}
                    onClick={() => {
                        // The button goes away, so the focus moves to the list's heading.
                        headingRef.current?.focus();
                        onDismissGenerateResult();
                    }}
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
    const sortedLines = sortGroceryLines(listedLines, stores);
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
        if (listedLines.length === 0 || activeFilter === null) {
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
                <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">Grocery List</h2>
            </div>

            {renderGenerateNotices()}

            {error && <p role="alert" className="text-red-400 mb-2">Error: {error}</p>}

            {/* Always mounted, so screen readers announce changes (U8). */}
            <div role="status" className="sticky top-0 z-[1] mb-2 bg-gray-900">
                {statusError && <p className="text-red-400 [overflow-wrap:anywhere]">{statusError}</p>}
                {undo && (
                    <div className="flex items-center gap-2">
                        <span className="flex-grow min-w-0 [overflow-wrap:anywhere]">
                            {undoOfferText(undo)}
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
                    lines={listedLines}
                    beforeAdd={settleDeletes}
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
                            const editingQty = qtyEditLineId === line.id;
                            return (
                                <li key={line.id} className="flex flex-col gap-1 p-3 rounded-lg bg-gray-800">
                                    {/* On a phone the controls wrap below a store line's name. */}
                                    <div className="flex flex-wrap items-center gap-x-2">
                                        <div className="flex items-center gap-2 flex-grow basis-44 min-w-0">
                                            {/* Locked while this line's editor is open, so a typed but
                                                unsaved quantity is never stocked as the old one. */}
                                            <button
                                                type="button"
                                                aria-label={`Check off ${name}`}
                                                disabled={rowWritePending || editingQty}
                                                className={`${TAP_TARGET} shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-700 disabled:opacity-40 disabled:hover:bg-transparent`}
                                                onClick={() => handleRowCheckOff(line)}
                                            >
                                                <CheckIcon size={20} />
                                            </button>
                                            {/* The name keeps a readable width; a long store name wraps under it. */}
                                            <div className="flex-1 min-w-0 flex flex-wrap items-center justify-end gap-2">
                                                <span className="flex-1 min-w-28 [overflow-wrap:anywhere]">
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
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-end ml-auto">
                                            <button
                                                type="button"
                                                id={qtyButtonId(line.id)}
                                                aria-label={`Edit quantity of ${name}: ${lineQtyLabel(line)}`}
                                                aria-expanded={editingQty}
                                                disabled={rowWritePending}
                                                className={`${TAP_TARGET} flex items-center justify-center gap-2 px-2 rounded-lg text-gray-300 whitespace-nowrap hover:bg-gray-700 disabled:opacity-40 disabled:hover:bg-transparent`}
                                                onClick={() => setQtyEditLineId(editingQty ? null : line.id)}
                                            >
                                                <span>{lineQtyLabel(line)}</span>
                                                <Pencil size={16} aria-hidden="true" />
                                            </button>
                                            {store && renderMoveButton(line, name, 'up')}
                                            {store && renderMoveButton(line, name, 'down')}
                                            <button
                                                type="button"
                                                aria-label={`Delete ${name}`}
                                                disabled={rowWritePending}
                                                className={`${TAP_TARGET} flex items-center justify-center rounded-lg hover:bg-gray-700 disabled:opacity-40 disabled:hover:bg-transparent`}
                                                onClick={() => handleDelete(line)}
                                            >
                                                <Trash2 size={20} aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                    {editingQty && (
                                        <GroceryQtyForm
                                            line={line}
                                            locked={rowWritePending}
                                            onSave={qty => handleSaveQty(line, qty)}
                                            onCancel={() => closeQtyEdit(line.id)}
                                        />
                                    )}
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
                    pending={dialogPending}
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
