import { useState } from 'react';

import { Ingredient, Product, Store } from '@/types/MealPlanTypes';
import type { ProductEditPayload } from '@/lib/productSave';
import { useProductEditFields } from '@/hooks/useProductEditFields';
import ProductEditFields from './ProductEditFields';

// "Edit product" form, shown from the scan modal's In Pantry view: sets an
// existing Product's store and ingredient (an existing one, a new one created
// inline, or "No ingredient"). The parent owns the save ([ingredient →] one
// PUT /product/{id}).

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
    const { storeId, setStoreId, fieldsProps, buildPayload } = useProductEditFields(product, ingredients);
    const [formError, setFormError] = useState<string | null>(null);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const result = buildPayload();
        if ('error' in result) {
            setFormError(result.error);
            return;
        }
        setFormError(null);
        onSubmit(result.payload);
    };

    return (
        <form noValidate onSubmit={handleSubmit}>
            <ProductEditFields
                product={product}
                stores={stores}
                storeId={storeId}
                onStoreChange={setStoreId}
                fieldsProps={fieldsProps}
            />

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

export default ProductEditForm;
