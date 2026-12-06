import { useState } from 'react';

import { Ingredient, Product, Store } from '@/types/MealPlanTypes';
import { labelClasses } from '@/components/Pantry/formStyles';
import { IngredientLink, NO_INGREDIENT, useIngredientLink } from '@/hooks/useIngredientLink';
import { productLabel } from '@/lib/products';
import IngredientLinkFields from './IngredientLinkFields';

// "Edit product" form, shown from the scan modal's In Pantry view: sets an
// existing Product's store and ingredient (an existing one, a new one created
// inline, or "No ingredient"). The parent owns the save ([ingredient →] one
// PUT /product/{id}).

export interface ProductEditPayload {
    // null: "No ingredient".
    ingredient: IngredientLink | null;
    // null: "No store".
    store_id: number | null;
}

type ProductEditFormProps = {
    product: Product;
    ingredients: Ingredient[];
    // Sorted by name by the parent.
    stores: Store[];
    saving: boolean;
    onSubmit: (payload: ProductEditPayload) => void;
    onCancel: () => void;
};

const ProductEditForm = ({
    product,
    ingredients,
    stores,
    saving,
    onSubmit,
    onCancel
}: ProductEditFormProps) => {
    // A stored id missing from `ingredients` falls back to "+ New ingredient"
    // (the hook's fallback); the parent's refDataWarning reports a failed fetch.
    const { fieldsProps, buildLink } = useIngredientLink(
        ingredients,
        product.ingredient_id == null ? NO_INGREDIENT : String(product.ingredient_id)
    );
    // The PUT sends this state, not the select's display: a stored store that
    // is missing from `stores` (failed fetch) shows "No store" but an unchanged
    // save keeps it.
    const [storeId, setStoreId] = useState<string>(
        product.store_id == null ? '' : String(product.store_id)
    );
    const [formError, setFormError] = useState<string | null>(null);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const result = buildLink();
        if ('error' in result) {
            setFormError(result.error);
            return;
        }
        setFormError(null);
        onSubmit({
            ingredient: result.link,
            store_id: storeId === '' ? null : Number(storeId)
        });
    };

    return (
        <form noValidate onSubmit={handleSubmit}>
            <div className="bg-gray-800 rounded-lg p-4 mb-4 border border-gray-700">
                <h3 className="font-bold mb-3 truncate">{productLabel(product)}</h3>
                <label htmlFor="edit-product-store" className={labelClasses}>
                    Store
                </label>
                <select
                    id="edit-product-store"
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

            <IngredientLinkFields {...fieldsProps} />

            {formError && <p className="text-red-500 text-sm mb-4">{formError}</p>}

            <div className="flex justify-end">
                <button
                    type="button"
                    className="bg-gray-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-50"
                    disabled={saving}
                    onClick={onCancel}
                >
                    Cancel
                </button>
                <button
                    type="submit"
                    className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                    disabled={saving}
                >
                    {saving ? 'Saving…' : 'Save'}
                </button>
            </div>
        </form>
    );
};

export default ProductEditForm;
