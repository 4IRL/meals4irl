import { useState } from 'react';
import { Plus } from 'lucide-react';

import { Product } from '@/types/MealPlanTypes';
import { inputClasses, labelClasses } from '@/components/Pantry/formStyles';
import { productLabel } from '@/lib/products';

// "Add Item"'s stand-in for the barcode scan: pick an existing product (any
// product, barcoded or not) or start a new barcode-less one. The search box
// comes first so an existing product is found before a duplicate is created.

type ProductPickerProps = {
    products: Product[];
    // The product list failed to load, so an empty list says nothing about
    // whether products exist.
    loadFailed?: boolean;
    onPick: (product: Product) => void;
    onNew: () => void;
};

// Case-insensitive match on name, brand or description.
const matchesSearch = (product: Product, search: string): boolean =>
    [product.name, product.brand, product.description].some(field =>
        field?.toLowerCase().includes(search)
    );

const ProductPicker = ({ products, loadFailed = false, onPick, onNew }: ProductPickerProps) => {
    const [search, setSearch] = useState<string>('');
    const normalizedSearch = search.trim().toLowerCase();
    const shown = products
        .filter(product => matchesSearch(product, normalizedSearch))
        .sort((first, second) => first.name.localeCompare(second.name));

    return (
        <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <label htmlFor="product-search" className={labelClasses}>
                Find a product
            </label>
            <input
                id="product-search"
                type="search"
                className={`${inputClasses} mb-3`}
                placeholder="name, brand or description"
                value={search}
                onChange={event => setSearch(event.target.value)}
            />
            {shown.length === 0 ? (
                <p className="text-sm text-gray-400">
                    {products.length > 0
                        ? 'No products match.'
                        : loadFailed
                          ? "Couldn't load products."
                          : 'No products yet.'}
                </p>
            ) : (
                <ul className="divide-y divide-gray-700">
                    {shown.map(product => (
                        <li key={product.id}>
                            <button
                                type="button"
                                className="w-full text-left py-2 px-1 hover:bg-gray-700 rounded"
                                onClick={() => onPick(product)}
                            >
                                {productLabel(product)}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <button
                type="button"
                className="w-full mt-4 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center justify-center"
                onClick={onNew}
            >
                <Plus size={16} className="mr-2" />
                New product
            </button>
        </div>
    );
};

export default ProductPicker;
