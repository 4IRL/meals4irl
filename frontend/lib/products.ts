import { Product } from '@/types/MealPlanTypes';
import { formatQtyUnit } from '@/lib/format';

export const productLabel = (product: Product): string =>
    `${product.name}${product.brand ? ` · ${product.brand}` : ''} (${formatQtyUnit(product.containerSize, product.containerUnit)})`;

// Products whose name equals `name`, ignoring case and surrounding whitespace.
// A barcode-less product has nothing else to dedupe on, so a same-named one is
// most likely the same item.
export const findSameNamedProducts = (products: Product[], name: string): Product[] => {
    const normalized = name.trim().toLowerCase();
    if (!normalized) return [];
    return products.filter(product => product.name.trim().toLowerCase() === normalized);
};
