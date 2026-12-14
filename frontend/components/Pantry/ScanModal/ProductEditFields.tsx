import type { Product, Store } from '@/types/MealPlanTypes';
import type { IngredientLinkFieldsProps } from '@/hooks/useIngredientLink';
import { labelClasses } from '@/components/shared/formStyles';
import { productLabel } from '@/lib/products';
import IngredientLinkFields from './IngredientLinkFields';

// A Product's store select and ingredient link fields, without a <form> or
// buttons, so both the scan modal's "Edit product" form and the pantry row's
// edit modal can embed them. State lives in useProductEditFields.

type ProductEditFieldsProps = {
    product: Product;
    // Sorted by name by the parent.
    stores: Store[];
    storeId: string;
    onStoreChange: (id: string) => void;
    fieldsProps: IngredientLinkFieldsProps;
    note?: string;
};

const ProductEditFields = ({
    product,
    stores,
    storeId,
    onStoreChange,
    fieldsProps,
    note
}: ProductEditFieldsProps) => (
    <>
        <div className="bg-gray-800 rounded-lg p-4 mb-4 border border-gray-700">
            <h3 className="font-bold mb-3 truncate">{productLabel(product)}</h3>
            {note && <p className="text-sm text-gray-400 mb-2">{note}</p>}
            <label htmlFor="edit-product-store" className={labelClasses}>
                Store
            </label>
            <select
                id="edit-product-store"
                className="w-40 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                value={storeId}
                onChange={event => onStoreChange(event.target.value)}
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
    </>
);

export default ProductEditFields;
