import { describe, it, expect } from 'vitest';

import { findSameNamedProducts, productLabel } from '@/lib/products';
import { Product } from '@/types/MealPlanTypes';

const strawberries: Product = {
    id: 4,
    name: 'Strawberries',
    brand: 'Driscoll',
    containerSize: 8,
    containerUnit: 'ozm'
};
const bananas: Product = { id: 5, name: 'Bananas', containerSize: 1, containerUnit: 'ea' };

describe('productLabel', () => {
    it('includes the brand when present', () => {
        expect(productLabel(strawberries)).toBe('Strawberries · Driscoll (8 ozm)');
        expect(productLabel(bananas)).toBe('Bananas (1 ea)');
    });
});

describe('findSameNamedProducts', () => {
    it('matches names ignoring case and surrounding whitespace', () => {
        expect(findSameNamedProducts([strawberries, bananas], '  STRAWBERRIES ')).toEqual([strawberries]);
    });

    it('ignores partial matches and blank names', () => {
        expect(findSameNamedProducts([strawberries], 'Straw')).toEqual([]);
        expect(findSameNamedProducts([strawberries], '   ')).toEqual([]);
    });
});
