import { useState } from 'react';

import type { Ingredient, Product } from '@/types/MealPlanTypes';
import { NO_INGREDIENT, useIngredientLink, type IngredientLinkFieldsProps } from '@/hooks/useIngredientLink';
import type { ProductEditPayload } from '@/lib/productSave';

// State for a Product's store and ingredient link fields, shared by the scan
// modal's "Edit product" form and the pantry row's edit modal. Each parent owns
// its own <form>, submit and save; buildPayload validates and builds the body.
export const useProductEditFields = (
    product: Product,
    ingredients: Ingredient[]
): {
    storeId: string;
    setStoreId: (id: string) => void;
    fieldsProps: IngredientLinkFieldsProps;
    buildPayload: () => { payload: ProductEditPayload } | { error: string };
} => {
    // A stored id missing from `ingredients` falls back to "+ New ingredient"
    // (the hook's fallback); the parent reports a failed ingredients fetch.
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

    const buildPayload = () => {
        const result = buildLink();
        if ('error' in result) return result;
        return {
            payload: {
                ingredient: result.link,
                store_id: storeId === '' ? null : Number(storeId)
            }
        };
    };

    return { storeId, setStoreId, fieldsProps, buildPayload };
};
