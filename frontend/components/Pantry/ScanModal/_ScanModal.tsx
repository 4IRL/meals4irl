import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, PackagePlus, Pencil, RotateCcw, ScanLine, X } from 'lucide-react';

import ScannerView from './ScannerView';
import BarcodeResult from './BarcodeResult';
import InstanceList, { AddInstancePayload } from './InstanceList';
import ProductCreateForm, { ProductCreatePayload } from './ProductCreateForm';
import ProductEditForm, { ProductEditPayload } from './ProductEditForm';
import ProductPicker from './ProductPicker';
import { useCamera } from '@/hooks/useCamera';
import { IngredientLink, ingredientOptionLabel } from '@/hooks/useIngredientLink';
import { useScanLoop } from '@/hooks/useScanLoop';
import { APIError } from '@/api/baseAPI';
import { productsAPI } from '@/api/productsAPI';
import { pantryAPI } from '@/api/pantryAPI';
import { roomsAPI } from '@/api/roomsAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { storesAPI } from '@/api/storesAPI';
import { restorePantryItem } from '@/lib/pantry';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import {
    Ingredient,
    IngredientCreate,
    PantryItem,
    Product,
    Room,
    Store
} from '@/types/MealPlanTypes';

// Full-screen pantry modal behind both "Scan Item" and "Add Item". Flow ported
// from barcode-scanner's ScanModal (feature/barcode-persistence), re-expressed
// over the meals4irl REST services:
//   scan mode:   scan → GET /product/by_barcode/{code}
//   manual mode: pick a product from a searchable list, or "New product"
//     known product   → list mode (adjust qty / archive-at-zero / restore / add another,
//                       or "Edit product" to set its store and ingredient)
//     unknown product → create form (product with its optional ingredient link, then
//                       the first pantry instance of that product); manual mode
//                       creates the product without a barcode
// Closing the modal unmounts it, which releases the camera via useCamera's
// unmount cleanup (the tab-switch teardown semantics of the source app).
// Manual mode never starts the camera.

type LookupState = 'idle' | 'loading' | 'done' | 'error';

export type PantryItemModalMode = 'scan' | 'manual';

type ScanModalProps = {
    mode?: PantryItemModalMode;
    onClose: () => void;
    checkDBForIngredient: (ingredientFormData: IngredientCreate) => Promise<number>;
    refreshPantry: () => void;
};

// Error text for messages and logs; a blank reason (e.g. an empty server
// detail) would otherwise leave "Could not …: ." with nothing after it.
const errorReason = (err: unknown): string =>
    (err instanceof Error ? err.message : String(err)).trim() || 'Unknown error';

// End a message with a full stop so a follow-on sentence can be appended.
const asSentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);

// Every save error names the step that failed ("Could not <step>: …") and
// says what an earlier step already wrote, so a failure after the ingredient
// write doesn't read as "nothing was saved". Each step overwrites failedStep
// before its first await.
type SaveProgress = { failedStep: string; savedNote: string | null };

const withSavedNote = (progress: SaveProgress, message: string): string =>
    progress.savedNote ? `${message} ${progress.savedNote}` : message;

// The In Pantry line's halves. An unknown or unset store or ingredient (absent,
// null, or not in the loaded list) reads as none, never as "unknown".
const productStoreName = (product: Product, stores: Store[]): string =>
    stores.find(store => store.id === product.store_id)?.name ?? 'No store';

const productIngredientLabel = (product: Product, ingredients: Ingredient[]): string => {
    const ingredient = ingredients.find(candidate => candidate.id === product.ingredient_id);
    return ingredient ? ingredientOptionLabel(ingredient) : 'No ingredient';
};

// One confirm for both modes: the archived row moves to "Previously removed"
// right away and is listed there whenever this product is reopened.
const ARCHIVE_CONFIRM_MESSAGE =
    'Quantity is 0 — archive this item? It moves to "Previously removed", where it can be restored.';

const ScanModal = ({
    mode = 'scan',
    onClose,
    checkDBForIngredient,
    refreshPantry
}: ScanModalProps) => {
    const manual = mode === 'manual';
    const { cameraActive, supported, cameraError, videoRef, detectorRef, startCamera, stopCamera } =
        useCamera();
    const { detected, clearDetected } = useScanLoop({
        cameraActive,
        detectorRef,
        videoRef,
        stopCamera
    });

    const [lookupState, setLookupState] = useState<LookupState>('idle');
    const [product, setProduct] = useState<Product | null>(null);
    const [instances, setInstances] = useState<PantryItem[]>([]);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [ingredients, setIngredients] = useState<Ingredient[]>([]);
    const [stores, setStores] = useState<Store[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [saving, setSaving] = useState<boolean>(false);
    // The instance committed at qty 0, awaiting the archive dialog's answer.
    const [archiveCandidate, setArchiveCandidate] = useState<PantryItem | null>(null);
    const [apiError, setApiError] = useState<string | null>(null);
    const [justSaved, setJustSaved] = useState<boolean>(false);
    // The known product's "Edit product" form is open (replaces the list view).
    const [editingProduct, setEditingProduct] = useState<boolean>(false);
    const [refDataWarning, setRefDataWarning] = useState<string | null>(null);
    // The reference-data fetch has settled (fulfilled or not): Edit product and
    // the store/ingredient line wait for it, so they never read empty lists.
    const [refDataSettled, setRefDataSettled] = useState<boolean>(false);
    // Manual mode's product list failed to load: the picker can't tell this
    // from "no products exist", and the same-name duplicate check is off.
    const [productsLoadFailed, setProductsLoadFailed] = useState<boolean>(false);
    const apiErrorRef = useRef<HTMLParagraphElement>(null);

    // The error renders at the top of the scrolling body, but Save sits at the
    // bottom of a long create form: on a phone the user would otherwise see
    // nothing happen. Bring each new error into view.
    useEffect(() => {
        if (apiError) apiErrorRef.current?.scrollIntoView({ block: 'nearest' });
    }, [apiError]);

    // Auto-start the camera on open: the "Scan Item" click is the user gesture,
    // and startCamera no-ops when unsupported or already running.
    useEffect(() => {
        if (!manual) void startCamera();
    }, [manual, startCamera]);

    // Reference data for the room, ingredient and store pickers (and, in
    // manual mode, the product picker). Failures are non-fatal to the flow
    // (the pickers just render their empty/default options), but are logged
    // and surfaced as a non-blocking notice so a failed fetch isn't
    // indistinguishable from "no rooms/ingredients/stores exist".
    useEffect(() => {
        let cancelled = false;
        void Promise.allSettled([
            roomsAPI.getRooms(),
            ingredientsAPI.getIngredients(),
            manual ? productsAPI.getProducts() : Promise.resolve([]),
            storesAPI.getStores()
        ]).then(
            ([roomsResult, ingredientsResult, productsResult, storesResult]) => {
                if (cancelled) return;
                setRefDataSettled(true);
                const failed: string[] = [];
                if (roomsResult.status === 'fulfilled') {
                    setRooms(roomsResult.value);
                } else {
                    const reason =
                        roomsResult.reason instanceof Error
                            ? roomsResult.reason.message
                            : String(roomsResult.reason);
                    console.error('Failed to load rooms:', reason);
                    failed.push('rooms');
                }
                if (ingredientsResult.status === 'fulfilled') {
                    setIngredients(ingredientsResult.value);
                } else {
                    const reason =
                        ingredientsResult.reason instanceof Error
                            ? ingredientsResult.reason.message
                            : String(ingredientsResult.reason);
                    console.error('Failed to load ingredients:', reason);
                    failed.push('ingredients');
                }
                const productsFailed = productsResult.status === 'rejected';
                setProductsLoadFailed(productsFailed);
                if (productsResult.status === 'fulfilled') {
                    setProducts(productsResult.value);
                } else {
                    const reason =
                        productsResult.reason instanceof Error
                            ? productsResult.reason.message
                            : String(productsResult.reason);
                    console.error('Failed to load products:', reason);
                    failed.push('products');
                }
                if (storesResult.status === 'fulfilled') {
                    setStores(
                        [...storesResult.value].sort((first, second) =>
                            first.name.localeCompare(second.name)
                        )
                    );
                } else {
                    const reason =
                        storesResult.reason instanceof Error
                            ? storesResult.reason.message
                            : String(storesResult.reason);
                    console.error('Failed to load stores:', reason);
                    failed.push('stores');
                }
                // Non-blocking: a failed fetch here would otherwise be
                // indistinguishable from "no rooms/ingredients/stores exist yet".
                // Without the product list, a typed name can't be matched
                // against existing products, so say the duplicate check is off.
                setRefDataWarning(
                    failed.length > 0
                        ? `Failed to load ${failed.join(', ')} — pickers may be empty` +
                              (productsFailed ? '; the same-name product check is off' : '')
                        : null
                );
            }
        );
        return () => {
            cancelled = true;
        };
    }, [manual]);

    // On detection: resolve the barcode to a product, then (if known) its
    // pantry instances — archived ones included so they stay restorable.
    useEffect(() => {
        if (!detected) return;
        let cancelled = false;
        setLookupState('loading');
        setApiError(null);
        void (async () => {
            try {
                const found = await productsAPI.getProductByBarcode(detected.value);
                if (cancelled) return;
                if (found) {
                    const items = await pantryAPI.getPantryItems({
                        product_id: found.id,
                        include_unlisted: true
                    });
                    if (cancelled) return;
                    setInstances(items);
                } else {
                    setInstances([]);
                }
                setProduct(found);
                setLookupState('done');
            } catch (err) {
                if (cancelled) return;
                setApiError(err instanceof Error ? err.message : 'Barcode lookup failed');
                setLookupState('error');
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [detected]);

    // Manual mode: a picked product opens its pantry instances (archived
    // included), exactly like a scanned known product. Each pick takes a
    // request id; a newer pick, "New product", "Choose another" or closing the
    // modal bumps it, so a stale response is dropped (the barcode lookup gets
    // the same guard from its effect's `cancelled` flag).
    const pickRequestRef = useRef(0);
    useEffect(
        () => () => {
            pickRequestRef.current += 1;
        },
        []
    );

    const pickProduct = async (picked: Product) => {
        const requestId = ++pickRequestRef.current;
        setLookupState('loading');
        setApiError(null);
        try {
            const items = await pantryAPI.getPantryItems({
                product_id: picked.id,
                include_unlisted: true
            });
            if (requestId !== pickRequestRef.current) return;
            setInstances(items);
            setEditingProduct(false);
            setProduct(picked);
            setLookupState('done');
        } catch (err) {
            if (requestId !== pickRequestRef.current) return;
            // Logged in every build, like the reference-data failures above; a
            // superseded pick's failure is dropped silently instead.
            const reason = errorReason(err);
            console.error('Failed to load pantry items for product', picked.id, reason);
            setApiError(`Could not load pantry items for ${picked.name}: ${asSentence(reason)}`);
            setLookupState('error');
        }
    };

    // Manual mode: "New product" opens the create form, like an unknown barcode.
    const startNewProduct = () => {
        pickRequestRef.current += 1;
        setProduct(null);
        setInstances([]);
        setEditingProduct(false);
        setApiError(null);
        setLookupState('done');
    };

    // "Scan another" / "Choose another": back to the scanner or picker. In scan
    // mode clearDetected() resets the dedupe ref so the same code re-triggers,
    // then the camera restarts.
    const startOver = () => {
        pickRequestRef.current += 1;
        setProduct(null);
        setInstances([]);
        setLookupState('idle');
        setJustSaved(false);
        setEditingProduct(false);
        setApiError(null);
        if (!manual) {
            clearDetected();
            void startCamera();
        }
    };

    const applyInstanceUpdate = (updated: PantryItem) => {
        setInstances(previous => previous.map(item => (item.id === updated.id ? updated : item)));
        refreshPantry();
    };

    // Refetch a product's pantry instances (archived included, so they stay
    // restorable). Best-effort: on failure the list just misses the latest
    // rows until the next lookup.
    const refetchInstances = async (productId: number) => {
        try {
            setInstances(
                await pantryAPI.getPantryItems({ product_id: productId, include_unlisted: true })
            );
        } catch (err) {
            // Best-effort refetch — keep whatever list is already shown, but
            // still log unconditionally (mirroring the rooms/ingredients
            // failures above) so a persistent production failure isn't invisible.
            const reason = errorReason(err);
            console.error('Failed to refresh instances for product', productId, reason);
        }
    };

    // Quantity commit: qty ≤ 0 (or unparseable input coerced to 0) means
    // archive — confirmed in the archive dialog, then soft-deleted via listed:false.
    const commitQty = (item: PantryItem, qty: number) => {
        const archive = !Number.isFinite(qty) || qty <= 0;
        if (archive) {
            setArchiveCandidate(item);
            return;
        }
        void saveQty(item, qty, false);
    };

    // The archive dialog's confirm; it stays open (loading) until the PUT settles.
    const confirmArchive = async () => {
        if (!archiveCandidate) return;
        await saveQty(archiveCandidate, 0, true);
        setArchiveCandidate(null);
    };

    const saveQty = async (item: PantryItem, qty: number, archive: boolean) => {
        setSaving(true);
        setApiError(null);
        try {
            const updated = archive
                ? await pantryAPI.updatePantry(item.id, { qty: 0, listed: false })
                : await pantryAPI.updatePantry(item.id, { qty });
            applyInstanceUpdate(updated);
        } catch (err) {
            setApiError(err instanceof Error ? err.message : 'Failed to update item');
        } finally {
            setSaving(false);
        }
    };

    // Restore an archived instance via the shared helper (same semantics as
    // the Pantry list restore).
    const restoreInstance = async (item: PantryItem) => {
        setSaving(true);
        setApiError(null);
        try {
            const updated = await restorePantryItem(item);
            applyInstanceUpdate(updated);
        } catch (err) {
            setApiError(err instanceof Error ? err.message : 'Failed to restore item');
        } finally {
            setSaving(false);
        }
    };

    // "Add another" for a known product: a new pantry instance of it.
    const addInstance = async (payload: AddInstancePayload): Promise<boolean> => {
        if (!product) return false;
        setSaving(true);
        setApiError(null);
        try {
            await pantryAPI.createPantryItem({
                product_id: product.id,
                qty: payload.qty,
                room_id: payload.room_id,
                lastStocked: payload.lastStocked
            });
            // The POST succeeded — the refetch below is only a display refresh.
            // If it fails, still report success: returning false would keep the
            // form open, and a retry would create a duplicate row.
            await refetchInstances(product.id);
            refreshPantry();
            return true;
        } catch (err) {
            setApiError(err instanceof Error ? err.message : 'Failed to add pantry item');
            return false;
        } finally {
            setSaving(false);
        }
    };

    // Resolve the create form's ingredient link to an id: an existing
    // ingredient (saving any density/unit edits first), or a new one, reused
    // when it already exists by (name, qualifiers). A null link ("No
    // ingredient") resolves to null without any call. Records the step in
    // flight and what it already wrote in `progress`.
    const resolveIngredient = async (
        link: IngredientLink | null,
        progress: SaveProgress
    ): Promise<number | null> => {
        if (link === null) return null;
        if (link.kind === 'existing') {
            // Save edited density/units before the product POST; if this
            // fails, nothing else has been created and the user can retry.
            if (link.update) {
                progress.failedStep = 'Could not update ingredient';
                const updatedIngredient = await ingredientsAPI.updateIngredient(link.id, link.update);
                progress.savedNote = 'Ingredient changes were saved.';
                setIngredients(previous =>
                    previous.map(ingredient =>
                        ingredient.id === updatedIngredient.id ? updatedIngredient : ingredient
                    )
                );
            }
            return link.id;
        }
        progress.failedStep = 'Could not look up ingredient';
        const existingId = await checkDBForIngredient(link.ingredient);
        if (existingId) return existingId;
        progress.failedStep = 'Could not create ingredient';
        const createdIngredient = await ingredientsAPI.createIngredient(link.ingredient);
        // A retry finds this ingredient by (name, qualifiers) and reuses it,
        // so say it exists rather than implying a redo.
        progress.savedNote = 'Ingredient was created.';
        // Keep the picker current: a later "Scan another" create form should
        // offer ingredients created during this session.
        setIngredients(previous => [...previous, createdIngredient]);
        return createdIngredient.id;
    };

    // Unknown product: resolve/create the ingredient (none for "No
    // ingredient"), then the product, then the first instance — each id
    // awaited before the next POST (avoids the create race between dependent
    // POSTs).
    const createProductAndInstance = async (payload: ProductCreatePayload) => {
        setSaving(true);
        setApiError(null);
        // The initial step is only a defensive default.
        const progress: SaveProgress = { failedStep: 'Could not save product', savedNote: null };
        try {
            const ingredientId = await resolveIngredient(payload.ingredient, progress);

            progress.failedStep = 'Could not create product';
            let createdProduct: Product;
            try {
                // Manual mode (no detection) creates a barcode-less product.
                createdProduct = await productsAPI.createProduct({
                    barcode: detected?.value,
                    format: detected?.format,
                    name: payload.name,
                    brand: payload.brand || undefined,
                    description: payload.description || undefined,
                    containerSize: payload.containerSize,
                    containerUnit: payload.containerUnit,
                    ...(ingredientId !== null && { ingredient_id: ingredientId }),
                    ...(payload.store_id !== null && { store_id: payload.store_id })
                });
            } catch (err) {
                // 409: the barcode was created concurrently elsewhere. Resubmitting
                // the form would re-409 forever, so look the product up and drop
                // into list mode instead of stranding the user on the create form.
                if (detected && err instanceof APIError && err.status === 409) {
                    // Log the original conflict: the recovery below replaces it
                    // with a friendlier message.
                    console.warn(
                        'Product create conflicted (409) for barcode',
                        detected.value,
                        '— loading the existing product:',
                        err.message
                    );
                    progress.failedStep = 'Could not load the existing product';
                    const existing = await productsAPI.getProductByBarcode(detected.value);
                    if (existing) {
                        await refetchInstances(existing.id);
                        setProduct(existing);
                        setApiError(
                            withSavedNote(
                                progress,
                                'This barcode was just added elsewhere — showing the existing product.'
                            )
                        );
                        return;
                    }
                    progress.failedStep = 'Could not create product';
                }
                throw err;
            }

            // The product POST succeeded, so the product now exists server-side;
            // add it to the manual picker's list so "Choose another" offers it.
            // If the pantry-item POST fails we must NOT leave the user on the
            // create form: resubmitting would re-POST the same barcode → 409
            // dead-end (or, without one, a duplicate product). Instead,
            // transition to list mode for the just-created product so "Add
            // another" can retry the pantry entry.
            setProducts(previous => [...previous, createdProduct]);
            try {
                await pantryAPI.createPantryItem({
                    product_id: createdProduct.id,
                    qty: payload.qty,
                    room_id: payload.room_id,
                    lastStocked: payload.lastStocked
                });

                refreshPantry();
                setProduct(createdProduct);
                setJustSaved(true);
            } catch (err) {
                const reason = errorReason(err);
                console.error('Failed to create pantry item for product', createdProduct.id, reason);
                await refetchInstances(createdProduct.id);
                setProduct(createdProduct);
                setApiError(
                    withSavedNote(
                        progress,
                        `Could not add to pantry: ${asSentence(reason)} The product was saved — use "Add another" to retry.`
                    )
                );
            }
        } catch (err) {
            setApiError(withSavedNote(progress, `${progress.failedStep}: ${asSentence(errorReason(err))}`));
        } finally {
            setSaving(false);
        }
    };

    // "Edit product": resolve the ingredient link like the create path, then
    // one PUT with the store and ingredient (explicit nulls clear them). A
    // store change also resets storeOrder, a position within the old store.
    // On failure the form stays open with the user's values for a retry.
    const saveProductEdit = async (payload: ProductEditPayload) => {
        if (!product) return;
        setSaving(true);
        setApiError(null);
        const progress: SaveProgress = { failedStep: 'Could not update product', savedNote: null };
        try {
            const ingredientId = await resolveIngredient(payload.ingredient, progress);
            progress.failedStep = 'Could not update product';
            // The frontend type allows store_id to be absent.
            const storeChanged = payload.store_id !== (product.store_id ?? null);
            const updated = await productsAPI.updateProduct(product.id, {
                ingredient_id: ingredientId,
                store_id: payload.store_id,
                ...(storeChanged && { storeOrder: null })
            });
            setProduct(updated);
            // Manual mode re-picks from this list, so keep it current.
            setProducts(previous => previous.map(item => (item.id === updated.id ? updated : item)));
            refreshPantry();
            setEditingProduct(false);
        } catch (err) {
            setApiError(withSavedNote(progress, `${progress.failedStep}: ${asSentence(errorReason(err))}`));
        } finally {
            setSaving(false);
        }
    };

    // Scan mode starts once a barcode is detected; manual mode once a product
    // (or "New product") is chosen.
    const started = manual ? lookupState !== 'idle' : detected !== null;
    const idleTitle = manual ? 'Add Item' : 'Scan Item';
    const HeaderIcon = manual ? PackagePlus : ScanLine;

    const title = !started
        ? idleTitle
        : justSaved
          ? 'Saved'
          : lookupState === 'done'
            ? product
                ? editingProduct
                    ? 'Edit Product'
                    : 'In Pantry'
                : 'New Product'
            : idleTitle;

    const startOverButton = (
        <button
            className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50"
            disabled={saving}
            onClick={startOver}
        >
            <RotateCcw size={16} className="mr-2" />
            {manual ? 'Choose another' : 'Scan another'}
        </button>
    );

    return (
        <div className="fixed inset-0 z-30 bg-gray-900 text-white flex flex-col">
            {/* Header */}
            <div className="flex justify-between items-center p-4 border-b border-gray-700">
                <h2 className="text-xl font-bold flex items-center">
                    <HeaderIcon size={22} className="mr-2 text-indigo-400" />
                    {title}
                </h2>
                <button
                    aria-label={manual ? 'Close' : 'Close scanner'}
                    className="p-2 rounded-full hover:bg-gray-700 transition-colors disabled:opacity-50"
                    disabled={saving}
                    onClick={onClose}
                >
                    <X size={20} />
                </button>
            </div>

            {/* Body */}
            <div className="flex-grow overflow-y-auto p-4 w-full max-w-2xl mx-auto">
                {apiError && (
                    <p ref={apiErrorRef} className="text-red-500 mb-4">
                        {apiError}
                    </p>
                )}
                {refDataWarning && <p className="text-yellow-500 mb-4">{refDataWarning}</p>}

                {justSaved && product ? (
                    <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
                        <CheckCircle2 size={40} className="mx-auto mb-3 text-green-500" />
                        <p className="font-medium mb-6">{product.name} added to the pantry.</p>
                        <div className="flex justify-center space-x-2">
                            {startOverButton}
                            <button
                                className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors"
                                onClick={onClose}
                            >
                                Done
                            </button>
                        </div>
                    </div>
                ) : !started ? (
                    manual ? (
                        <ProductPicker
                            products={products}
                            loadFailed={productsLoadFailed}
                            onPick={picked => void pickProduct(picked)}
                            onNew={startNewProduct}
                        />
                    ) : (
                        <ScannerView
                            supported={supported}
                            cameraActive={cameraActive}
                            cameraError={cameraError}
                            videoRef={videoRef}
                            onStart={() => void startCamera()}
                            onStop={stopCamera}
                        />
                    )
                ) : (
                    <>
                        {detected && <BarcodeResult detected={detected} />}
                        {lookupState === 'loading' && (
                            <p className="text-gray-400">
                                {manual ? 'Loading pantry items…' : 'Looking up product…'}
                            </p>
                        )}
                        {lookupState === 'error' && (
                            <div className="flex space-x-2">{startOverButton}</div>
                        )}
                        {lookupState === 'done' && product && editingProduct && (
                            <ProductEditForm
                                product={product}
                                ingredients={ingredients}
                                stores={stores}
                                saving={saving}
                                onSubmit={payload => void saveProductEdit(payload)}
                                // Cancel also clears a failed save's error.
                                onCancel={() => {
                                    setEditingProduct(false);
                                    setApiError(null);
                                }}
                            />
                        )}
                        {lookupState === 'done' && product && !editingProduct && (
                            <>
                                {refDataSettled && (
                                    <p className="text-sm text-gray-400 mb-2 truncate">
                                        {productStoreName(product, stores)} ·{' '}
                                        {productIngredientLabel(product, ingredients)}
                                    </p>
                                )}
                                <InstanceList
                                    product={product}
                                    instances={instances}
                                    rooms={rooms}
                                    saving={saving}
                                    onCommitQty={commitQty}
                                    onRestore={restoreInstance}
                                    onAddInstance={addInstance}
                                />
                                <div className="mt-4 flex space-x-2">
                                    {startOverButton}
                                    {/* Hidden, not disabled, until the pickers' data loads. */}
                                    {refDataSettled && (
                                        <button
                                            className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors flex items-center disabled:opacity-50"
                                            disabled={saving}
                                            // An earlier message must not read as an edit failure.
                                            onClick={() => {
                                                setEditingProduct(true);
                                                setApiError(null);
                                            }}
                                        >
                                            <Pencil size={16} className="mr-2" />
                                            Edit product
                                        </button>
                                    )}
                                </div>
                            </>
                        )}
                        {lookupState === 'done' && !product && (
                            <ProductCreateForm
                                rooms={rooms}
                                ingredients={ingredients}
                                stores={stores}
                                // Without a barcode, a same-named product is the
                                // only duplicate signal; scan mode skips it.
                                sameNameMatch={
                                    manual
                                        ? { products, onUse: picked => void pickProduct(picked) }
                                        : undefined
                                }
                                saving={saving}
                                onSubmit={payload => void createProductAndInstance(payload)}
                                onCancel={startOver}
                            />
                        )}
                    </>
                )}
            </div>
            {/* ConfirmDialog is z-50, above this z-30 modal. */}
            <ConfirmDialog
                open={archiveCandidate !== null}
                title="Archive item?"
                confirmLabel="Archive"
                onConfirm={() => void confirmArchive()}
                onCancel={() => setArchiveCandidate(null)}
                loading={saving}
            >
                <p>{ARCHIVE_CONFIRM_MESSAGE}</p>
            </ConfirmDialog>
        </div>
    );
};

export default ScanModal;
