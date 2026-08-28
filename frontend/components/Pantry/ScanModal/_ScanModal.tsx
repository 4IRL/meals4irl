import { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, ScanLine, X } from 'lucide-react';

import ScannerView from './ScannerView';
import BarcodeResult from './BarcodeResult';
import InstanceList, { AddInstancePayload } from './InstanceList';
import ProductCreateForm, { ProductCreatePayload } from './ProductCreateForm';
import { useCamera } from '../../../hooks/useCamera';
import { useScanLoop } from '../../../hooks/useScanLoop';
import { APIError } from '../../../apiServiceClasses/baseAPI';
import { productsAPI } from '../../../apiServiceClasses/productsAPI';
import { pantryAPI } from '../../../apiServiceClasses/pantryAPI';
import { roomsAPI } from '../../../apiServiceClasses/roomsAPI';
import { ingredientsAPI } from '../../../apiServiceClasses/ingredientsAPI';
import { restorePantryItem } from '../../../lib/pantry';
import {
    Ingredient,
    IngredientCreate,
    PantryItem,
    PantryItemCreate,
    Product,
    Room
} from '../../../types/MealPlanTypes';

// Full-screen scanner modal for the Pantry tab. Flow ported from
// barcode-scanner's ScanModal (feature/barcode-persistence), re-expressed over
// the meals4irl REST services:
//   scan → GET /product/by_barcode/{code}
//     known product   → list mode (adjust qty / archive-at-zero / restore / add another)
//     unknown product → create form (product + required ingredient link + first instance)
// Closing the modal unmounts it, which releases the camera via useCamera's
// unmount cleanup (the tab-switch teardown semantics of the source app).

type LookupState = 'idle' | 'loading' | 'done' | 'error';

type ScanModalProps = {
    onClose: () => void;
    checkDBForIngredient: (ingredientFormData: IngredientCreate) => Promise<number>;
    refreshPantry: () => void;
};

const ScanModal = ({ onClose, checkDBForIngredient, refreshPantry }: ScanModalProps) => {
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
    const [saving, setSaving] = useState<boolean>(false);
    const [apiError, setApiError] = useState<string | null>(null);
    const [justSaved, setJustSaved] = useState<boolean>(false);
    const [refDataWarning, setRefDataWarning] = useState<string | null>(null);

    // Auto-start the camera on open: the "Scan Item" click is the user gesture,
    // and startCamera no-ops when unsupported or already running.
    useEffect(() => {
        void startCamera();
    }, [startCamera]);

    // Reference data for the room pickers and ingredient suggestions. Failures
    // are non-fatal to the flow (the pickers just render their empty/default
    // options), but are logged and surfaced as a non-blocking notice so a
    // failed fetch isn't indistinguishable from "no rooms/ingredients exist".
    useEffect(() => {
        let cancelled = false;
        void Promise.allSettled([roomsAPI.getRooms(), ingredientsAPI.getIngredients()]).then(
            ([roomsResult, ingredientsResult]) => {
                if (cancelled) return;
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
                // Non-blocking: a failed fetch here would otherwise be
                // indistinguishable from "no rooms/ingredients exist yet".
                setRefDataWarning(
                    failed.length > 0 ? `Failed to load ${failed.join(' and ')} — pickers may be empty` : null
                );
            }
        );
        return () => {
            cancelled = true;
        };
    }, []);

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

    // "Scan another": clearDetected() resets the dedupe ref so the same code
    // re-triggers, then the camera restarts.
    const scanAnother = () => {
        clearDetected();
        setProduct(null);
        setInstances([]);
        setLookupState('idle');
        setJustSaved(false);
        setApiError(null);
        void startCamera();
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
            const reason = err instanceof Error ? err.message : String(err);
            console.error('Failed to refresh instances for product', productId, reason);
        }
    };

    // Quantity commit: qty ≤ 0 (or unparseable input coerced to 0) means
    // archive — confirmed with the user, then soft-deleted via listed:false.
    const commitQty = async (item: PantryItem, qty: number) => {
        const archive = !Number.isFinite(qty) || qty <= 0;
        if (
            archive &&
            !window.confirm('Quantity is 0 — archive this item? It can be restored by re-scanning.')
        ) {
            return;
        }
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

    // "Add another" for a known product: new instance prefilled from the
    // product (container size/unit + brand copied, ingredient link inherited).
    const addInstance = async (payload: AddInstancePayload): Promise<boolean> => {
        if (!product) return false;
        setSaving(true);
        setApiError(null);
        try {
            await pantryAPI.createPantryItem({
                ingredient_id: product.ingredient_id,
                product_id: product.id,
                containerSize: product.containerSize,
                // Cast: Product.containerUnit stays string on the wire type,
                // but the backend enum-validates it, so stored values are in
                // the ContainerUnit vocabulary.
                containerUnit: product.containerUnit as PantryItemCreate['containerUnit'],
                brand: product.brand ?? undefined,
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

    // Unknown product: resolve/create the ingredient, then the product, then
    // the first instance — each id awaited before the next POST (avoids the
    // create race noted at _CreatePantryItemModal.tsx:87).
    const createProductAndInstance = async (payload: ProductCreatePayload) => {
        if (!detected) return;
        setSaving(true);
        setApiError(null);
        try {
            const ingredientFormData: IngredientCreate = {
                name: payload.ingredientName,
                qualifiers: payload.ingredientQualifiers
            };
            let ingredientId = await checkDBForIngredient(ingredientFormData);
            if (!ingredientId) {
                const createdIngredient = await ingredientsAPI.createIngredient(ingredientFormData);
                ingredientId = createdIngredient.id;
                // Keep the datalist current: a later "Scan another" create form
                // should suggest ingredients created during this session.
                setIngredients(previous => [...previous, createdIngredient]);
            }

            let createdProduct: Product;
            try {
                createdProduct = await productsAPI.createProduct({
                    barcode: detected.value,
                    format: detected.format,
                    name: payload.name,
                    brand: payload.brand || undefined,
                    description: payload.description || undefined,
                    containerSize: payload.containerSize,
                    containerUnit: payload.containerUnit,
                    ingredient_id: ingredientId
                });
            } catch (err) {
                // 409: the barcode was created concurrently elsewhere. Resubmitting
                // the form would re-409 forever, so look the product up and drop
                // into list mode instead of stranding the user on the create form.
                if (err instanceof APIError && err.status === 409) {
                    const existing = await productsAPI.getProductByBarcode(detected.value);
                    if (existing) {
                        await refetchInstances(existing.id);
                        setProduct(existing);
                        setApiError(
                            'This barcode was just added elsewhere — showing the existing product.'
                        );
                        return;
                    }
                }
                throw err;
            }

            // The product POST succeeded, so the barcode now exists server-side.
            // If the pantry-item POST fails we must NOT leave the user on the
            // create form: resubmitting would re-POST the same barcode → 409
            // dead-end. Instead, transition to list mode for the just-created
            // product so "Add another" can retry the pantry entry.
            try {
                await pantryAPI.createPantryItem({
                    ingredient_id: ingredientId,
                    product_id: createdProduct.id,
                    containerSize: createdProduct.containerSize,
                    // Cast: see addInstance — Product.containerUnit is string
                    // on the wire type but backend-validated to ContainerUnit.
                    containerUnit: createdProduct.containerUnit as PantryItemCreate['containerUnit'],
                    brand: createdProduct.brand ?? undefined,
                    qty: payload.qty,
                    room_id: payload.room_id,
                    lastStocked: payload.lastStocked
                });

                refreshPantry();
                setProduct(createdProduct);
                setJustSaved(true);
            } catch (err) {
                const reason = err instanceof Error ? err.message : String(err);
                console.error('Failed to create pantry item for product', createdProduct.id, reason);
                await refetchInstances(createdProduct.id);
                setProduct(createdProduct);
                setApiError(
                    'Product saved, but the pantry entry failed — use "Add another" to retry.'
                );
            }
        } catch (err) {
            setApiError(err instanceof Error ? err.message : 'Failed to save product');
        } finally {
            setSaving(false);
        }
    };

    const title = !detected
        ? 'Scan Item'
        : justSaved
          ? 'Saved'
          : lookupState === 'done'
            ? product
                ? 'In Pantry'
                : 'New Product'
            : 'Scan Item';

    const scanAnotherButton = (
        <button
            className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50"
            disabled={saving}
            onClick={scanAnother}
        >
            <RotateCcw size={16} className="mr-2" />
            Scan another
        </button>
    );

    return (
        <div className="fixed inset-0 z-30 bg-gray-900 text-white flex flex-col">
            {/* Header */}
            <div className="flex justify-between items-center p-4 border-b border-gray-700">
                <h2 className="text-xl font-bold flex items-center">
                    <ScanLine size={22} className="mr-2 text-indigo-400" />
                    {title}
                </h2>
                <button
                    aria-label="Close scanner"
                    className="p-2 rounded-full hover:bg-gray-700 transition-colors disabled:opacity-50"
                    disabled={saving}
                    onClick={onClose}
                >
                    <X size={20} />
                </button>
            </div>

            {/* Body */}
            <div className="flex-grow overflow-y-auto p-4 w-full max-w-2xl mx-auto">
                {apiError && <p className="text-red-500 mb-4">{apiError}</p>}
                {refDataWarning && <p className="text-yellow-500 mb-4">{refDataWarning}</p>}

                {justSaved && product ? (
                    <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
                        <CheckCircle2 size={40} className="mx-auto mb-3 text-green-500" />
                        <p className="font-medium mb-6">{product.name} added to the pantry.</p>
                        <div className="flex justify-center space-x-2">
                            {scanAnotherButton}
                            <button
                                className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors"
                                onClick={onClose}
                            >
                                Done
                            </button>
                        </div>
                    </div>
                ) : !detected ? (
                    <ScannerView
                        supported={supported}
                        cameraActive={cameraActive}
                        cameraError={cameraError}
                        videoRef={videoRef}
                        onStart={() => void startCamera()}
                        onStop={stopCamera}
                    />
                ) : (
                    <>
                        <BarcodeResult detected={detected} />
                        {lookupState === 'loading' && (
                            <p className="text-gray-400">Looking up product…</p>
                        )}
                        {lookupState === 'error' && (
                            <div className="flex space-x-2">{scanAnotherButton}</div>
                        )}
                        {lookupState === 'done' && product && (
                            <>
                                <InstanceList
                                    product={product}
                                    instances={instances}
                                    rooms={rooms}
                                    saving={saving}
                                    onCommitQty={commitQty}
                                    onRestore={restoreInstance}
                                    onAddInstance={addInstance}
                                />
                                <div className="mt-4 flex space-x-2">{scanAnotherButton}</div>
                            </>
                        )}
                        {lookupState === 'done' && !product && (
                            <ProductCreateForm
                                rooms={rooms}
                                ingredients={ingredients}
                                saving={saving}
                                onSubmit={payload => void createProductAndInstance(payload)}
                                onCancel={scanAnother}
                            />
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default ScanModal;
