import { useState } from 'react';
import dayjs from 'dayjs';

import { containerUnitOptions } from '@/assets/constants';
import { Ingredient, Product, ProductCreate, Room, Store } from '@/types/MealPlanTypes';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { IngredientLink, useIngredientLink } from '@/hooks/useIngredientLink';
import { unitLabel } from '@/lib/format';
import { findSameNamedProducts, productLabel } from '@/lib/products';
import IngredientLinkFields from './IngredientLinkFields';

// New-product "create form", shown for an unknown barcode (scan mode) or
// "New product" (manual mode, barcode-less): product fields (with an
// optional store) + an optional ingredient link (pick an existing Ingredient,
// create one with its full fields, or choose "No ingredient") + the first
// pantry-instance fields. In manual mode it also warns when the typed name
// matches an existing product.
// The parent owns the POST sequence ([ingredient →] product → pantry item,
// each awaited in order).
// The grocery check-off dialog reuses it with `fixedIngredient` (no link
// fields; the product links to that ingredient) and `includePantryEntry={false}`
// (no pantry fields; the dialog stocks through the check-off PUT instead).

export interface ProductCreatePayload {
    name: string;
    brand: string;
    description: string;
    containerSize: number;
    containerUnit: ProductCreate['containerUnit'];
    // null: "No ingredient" (a non-food item).
    ingredient: IngredientLink | null;
    // null: "No store".
    store_id: number | null;
    // The first pantry instance. With includePantryEntry={false} these are the
    // placeholders qty 1, room_id null and lastStocked today, which the caller
    // ignores.
    qty: number;
    room_id: number | null;
    lastStocked: string;
}

type ProductCreateFormProps = {
    rooms: Room[];
    ingredients: Ingredient[];
    // Sorted by name by the parent; optional so direct renders need not pass it.
    stores?: Store[];
    // Manual (barcode-less) mode only: existing products to warn about when the
    // typed name matches one, and the handler that switches to it instead.
    // Omitted (scan mode), the same-name check is off.
    sameNameMatch?: {
        products: Product[];
        onUse: (product: Product) => void;
    };
    // Set: hide the ingredient-link fields and link the new product to this
    // ingredient.
    fixedIngredient?: Ingredient;
    // false: hide the "Pantry Entry" section and skip its validation.
    includePantryEntry?: boolean;
    saving: boolean;
    onSubmit: (payload: ProductCreatePayload) => void;
    onCancel: () => void;
};

const ProductCreateForm = ({
    rooms,
    ingredients,
    stores = [],
    sameNameMatch,
    fixedIngredient,
    includePantryEntry = true,
    saving,
    onSubmit,
    onCancel
}: ProductCreateFormProps) => {
    const [name, setName] = useState<string>('');
    const [brand, setBrand] = useState<string>('');
    const [description, setDescription] = useState<string>('');
    const [containerSize, setContainerSize] = useState<string>('1');
    // Typed as the closed union (not string): the select below only offers
    // containerUnitOptions, so the compiler enforces the vocabulary end-to-end
    // — unlike EditPantryItemModal, no legacy out-of-list unit can enter here.
    const [containerUnit, setContainerUnit] = useState<ProductCreate['containerUnit']>('ea');
    const [qty, setQty] = useState<string>('1');
    const [roomId, setRoomId] = useState<string>('');
    const [storeId, setStoreId] = useState<string>('');
    const [lastStocked, setLastStocked] = useState<string>(dayjs().format('YYYY-MM-DD'));
    const [formError, setFormError] = useState<string | null>(null);
    const { fieldsProps, buildLink } = useIngredientLink(ingredients);

    const sameNamedProducts = sameNameMatch
        ? findSameNamedProducts(sameNameMatch.products, name)
        : [];

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const parsedContainerSize = Number(containerSize);
        const parsedQty = Number(qty);

        if (!name.trim()) {
            setFormError('Product name is required.');
            return;
        }
        if (!Number.isFinite(parsedContainerSize) || parsedContainerSize <= 0) {
            setFormError('Container size must be greater than 0.');
            return;
        }
        const result: ReturnType<typeof buildLink> = fixedIngredient
            ? { link: { kind: 'existing', id: fixedIngredient.id } }
            : buildLink();
        if ('error' in result) {
            setFormError(result.error);
            return;
        }
        if (includePantryEntry && (!Number.isFinite(parsedQty) || parsedQty <= 0)) {
            setFormError('Quantity must be greater than 0.');
            return;
        }
        setFormError(null);
        const today = dayjs().format('YYYY-MM-DD');

        onSubmit({
            name: name.trim(),
            brand: brand.trim(),
            description: description.trim(),
            containerSize: parsedContainerSize,
            containerUnit,
            ingredient: result.link,
            store_id: storeId === '' ? null : Number(storeId),
            ...(includePantryEntry
                ? {
                      qty: parsedQty,
                      room_id: roomId === '' ? null : Number(roomId),
                      // A cleared date input submits '' which the backend 422s — fall back to today.
                      lastStocked: lastStocked || today
                  }
                : { qty: 1, room_id: null, lastStocked: today })
        });
    };

    return (
        <form onSubmit={handleSubmit}>
            {/* Product identity */}
            <div className="bg-gray-800 rounded-lg p-4 mb-4 border border-gray-700">
                <h3 className="font-bold mb-3">New Product</h3>
                <div className="mb-4">
                    <label htmlFor="product-name" className={labelClasses}>
                        Product Name
                    </label>
                    <input
                        id="product-name"
                        type="text"
                        className={inputClasses}
                        placeholder="e.g. Old World Style Traditional Spaghetti Sauce"
                        value={name}
                        onChange={event => setName(event.target.value)}
                        required
                    />
                </div>
                {sameNamedProducts.length > 0 && (
                    <div
                        role="alert"
                        className="mb-4 p-3 rounded-lg border border-yellow-600 bg-yellow-900/40 text-sm text-yellow-200"
                    >
                        <p className="mb-2">
                            A product with this name already exists. Saving creates a separate
                            product; to add stock to an existing one, use it instead.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {sameNamedProducts.map(product => (
                                <button
                                    key={product.id}
                                    type="button"
                                    className="bg-yellow-700 text-white px-3 py-1 rounded-lg hover:bg-yellow-600 transition-colors disabled:opacity-50"
                                    disabled={saving}
                                    onClick={() => sameNameMatch?.onUse(product)}
                                >
                                    Use {productLabel(product)}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                <div className="flex flex-wrap gap-4 mb-4">
                    <div className="flex-1 min-w-40">
                        <label htmlFor="product-brand" className={labelClasses}>
                            Brand
                        </label>
                        <input
                            id="product-brand"
                            type="text"
                            className={inputClasses}
                            placeholder="e.g. Ragu"
                            value={brand}
                            onChange={event => setBrand(event.target.value)}
                        />
                    </div>
                    <div className="flex-1 min-w-40">
                        <label htmlFor="product-description" className={labelClasses}>
                            Description
                        </label>
                        <input
                            id="product-description"
                            type="text"
                            className={inputClasses}
                            placeholder="variant, flavour, notes"
                            value={description}
                            onChange={event => setDescription(event.target.value)}
                        />
                    </div>
                </div>
                <div className="flex gap-4">
                    <div>
                        <label htmlFor="product-container-size" className={labelClasses}>
                            Container Size
                        </label>
                        <input
                            id="product-container-size"
                            type="number"
                            min="0.01"
                            step="0.01"
                            className="w-28 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            value={containerSize}
                            onChange={event => setContainerSize(event.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="product-container-unit" className={labelClasses}>
                            Container Unit
                        </label>
                        <select
                            id="product-container-unit"
                            className="w-28 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            value={containerUnit}
                            // Cast at the DOM boundary: event.target.value is
                            // string, but the select only offers containerUnitOptions.
                            onChange={event => setContainerUnit(event.target.value as ProductCreate['containerUnit'])}
                        >
                            {containerUnitOptions.map(unit => (
                                <option key={unit} value={unit}>
                                    {unitLabel(unit)}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
                <div className="mt-4">
                    <label htmlFor="product-store" className={labelClasses}>
                        Store
                    </label>
                    <select
                        id="product-store"
                        className="w-40 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        value={storeId}
                        onChange={event => setStoreId(event.target.value)}
                    >
                        <option value="">No store</option>
                        {stores.map(store => (
                            <option key={store.id} value={store.id}>
                                {store.name}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {!fixedIngredient && <IngredientLinkFields {...fieldsProps} />}

            {/* First pantry instance */}
            {includePantryEntry && (
                <div className="bg-gray-800 rounded-lg p-4 mb-4 border border-gray-700">
                    <h3 className="font-bold mb-3">Pantry Entry</h3>
                    <div className="flex flex-wrap gap-4">
                        <div>
                            <label htmlFor="instance-qty" className={labelClasses}>
                                Quantity
                            </label>
                            <input
                                id="instance-qty"
                                type="number"
                                min="0.01"
                                step="0.01"
                                className="w-24 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                value={qty}
                                onChange={event => setQty(event.target.value)}
                            />
                        </div>
                        <div>
                            <label htmlFor="instance-room" className={labelClasses}>
                                Room
                            </label>
                            <select
                                id="instance-room"
                                className="w-40 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                value={roomId}
                                onChange={event => setRoomId(event.target.value)}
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
                            <label htmlFor="instance-stocked" className={labelClasses}>
                                Stocked on
                            </label>
                            <input
                                id="instance-stocked"
                                type="date"
                                className="p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                value={lastStocked}
                                onChange={event => setLastStocked(event.target.value)}
                            />
                        </div>
                    </div>
                </div>
            )}

            {formError && <p className="text-red-500 text-sm mb-4">{formError}</p>}

            <div className="flex justify-end">
                <button
                    type="button"
                    className="min-h-12 bg-gray-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-50"
                    disabled={saving}
                    onClick={onCancel}
                >
                    Cancel
                </button>
                <button
                    type="submit"
                    className="min-h-12 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                    disabled={saving}
                >
                    {saving ? 'Saving…' : 'Save'}
                </button>
            </div>
        </form>
    );
};

export default ProductCreateForm;
