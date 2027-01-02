import { describe, it, expect } from 'vitest';

import {
    canMove,
    filterGroceryLines,
    groceryAddMatches,
    groceryLineName,
    lineStoreId,
    parseLineQty,
    planMove,
    sortGroceryLines,
    substitutesText
} from '@/lib/groceries';
import { GroceryListItem, GrocerySwap, Ingredient, Product, Store } from '@/types/MealPlanTypes';

const aldi: Store = { id: 1, name: 'Aldi', color: '#0000ff' };
const costco: Store = { id: 2, name: 'Costco', color: '#ff0000' };
const stores: Store[] = [aldi, costco];

const makeProduct = (
    id: number,
    name: string,
    storeId: number | null,
    storeOrder: number | null
): Product => ({ id, name, containerSize: 1, containerUnit: 'ea', store_id: storeId, storeOrder });

const productLine = (id: number, product: Product): GroceryListItem => ({
    id,
    product_id: product.id,
    ingredient_id: null,
    qty: 1,
    unit: null,
    checked: false,
    source: 'manual',
    product,
    ingredient: null
});

const ingredientLine = (id: number, ingredient: Ingredient): GroceryListItem => ({
    id,
    product_id: null,
    ingredient_id: ingredient.id,
    qty: 2,
    unit: 'ea',
    checked: false,
    source: 'manual',
    product: null,
    ingredient
});

const eggs: Ingredient = { id: 7, name: 'Eggs', qualifiers: ['large'] };
const basil: Ingredient = { id: 8, name: 'basil' };

const aldiMilk = makeProduct(11, 'Milk', 1, 1);
const aldiBread = makeProduct(12, 'Bread', 1, 2);
const costcoRice = makeProduct(21, 'Rice', 2, 1);
const looseBags = makeProduct(30, 'Bags', null, null);
const orphanSoap = makeProduct(40, 'Soap', 99, 1);

const aldiMilkLine = productLine(101, aldiMilk);
const aldiBreadLine = productLine(102, aldiBread);
const costcoRiceLine = productLine(103, costcoRice);
const looseBagsLine = productLine(104, looseBags);
const orphanSoapLine = productLine(105, orphanSoap);
const eggsLine = ingredientLine(106, eggs);
const basilLine = ingredientLine(107, basil);

const allLines = [aldiBreadLine, orphanSoapLine, costcoRiceLine, eggsLine, aldiMilkLine, looseBagsLine, basilLine];
const ids = (lines: GroceryListItem[]): number[] => lines.map(line => line.id);

describe('parseLineQty', () => {
    it.each([['2', 2], [' 2.5 ', 2.5], ['.5', 0.5], ['3.', 3]])('reads %j as %d', (text, qty) => {
        expect(parseLineQty(text)).toBe(qty);
    });

    it.each(['', '  ', '0', '0.0', '-1', '1,5', '1e3', '0x10', 'Infinity', '9'.repeat(400)])('refuses %j', text => {
        expect(parseLineQty(text)).toBeNull();
    });
});

describe('groceryLineName', () => {
    it('labels product lines with productLabel', () => {
        expect(groceryLineName(aldiMilkLine)).toBe('Milk (1x)');
    });

    it('labels ingredient lines with ingredientOptionLabel', () => {
        expect(groceryLineName(eggsLine)).toBe('Eggs (large)');
        expect(groceryLineName(basilLine)).toBe('basil');
    });

    it('falls back to the line id when neither is embedded', () => {
        expect(groceryLineName({ ...eggsLine, ingredient: null })).toBe('Item #106');
    });
});

describe('lineStoreId', () => {
    const storeIds = new Set([1, 2]);

    it('returns the store id of a product line with a known store', () => {
        expect(lineStoreId(aldiMilkLine, storeIds)).toBe(1);
        expect(lineStoreId(costcoRiceLine, storeIds)).toBe(2);
    });

    it('returns null for ingredient lines, store-less products and unknown stores', () => {
        expect(lineStoreId(eggsLine, storeIds)).toBeNull();
        expect(lineStoreId(looseBagsLine, storeIds)).toBeNull();
        expect(lineStoreId(orphanSoapLine, storeIds)).toBeNull();
    });
});

describe('sortGroceryLines', () => {
    it('puts unordered lines first by name (case-insensitive), then store lines interleaved', () => {
        expect(ids(sortGroceryLines(allLines, stores))).toEqual([
            looseBagsLine.id, // Bags
            basilLine.id, // basil
            eggsLine.id, // Eggs (large)
            orphanSoapLine.id, // Soap (unknown store 99)
            aldiMilkLine.id, // Aldi #1
            costcoRiceLine.id, // Costco #1
            aldiBreadLine.id // Aldi #2
        ]);
    });

    it('sorts null storeOrder first, then by product name, then id', () => {
        const ant = productLine(3, makeProduct(3, 'Ant', 1, null));
        const zedA = productLine(5, makeProduct(5, 'Zed', 1, null));
        const zedB = productLine(4, makeProduct(4, 'Zed', 1, null));
        expect(ids(sortGroceryLines([aldiMilkLine, zedA, zedB, ant], stores))).toEqual([3, 4, 5, aldiMilkLine.id]);
    });

    it('does not mutate its input', () => {
        const input = [...allLines];
        sortGroceryLines(input, stores);
        expect(ids(input)).toEqual(ids(allLines));
    });
});

describe('filterGroceryLines', () => {
    const sorted = sortGroceryLines(allLines, stores);

    it('keeps everything under All', () => {
        expect(filterGroceryLines(sorted, null, stores)).toEqual(sorted);
    });

    it('keeps the unordered section plus that store under a store filter', () => {
        expect(ids(filterGroceryLines(sorted, 1, stores))).toEqual([
            looseBagsLine.id,
            basilLine.id,
            eggsLine.id,
            orphanSoapLine.id,
            aldiMilkLine.id,
            aldiBreadLine.id
        ]);
        expect(ids(filterGroceryLines(sorted, 2, stores))).toEqual([
            looseBagsLine.id,
            basilLine.id,
            eggsLine.id,
            orphanSoapLine.id,
            costcoRiceLine.id
        ]);
    });
});

describe('planMove', () => {
    const catalogA = makeProduct(1, 'A', 1, 1);
    const catalogB = makeProduct(2, 'B', 1, 2);
    const catalogC = makeProduct(3, 'C', 1, 3);
    const catalogD = makeProduct(4, 'D', 1, 4);
    const catalog = [catalogA, catalogB, catalogC, catalogD];

    describe('with A and D listed', () => {
        const sorted = sortGroceryLines([productLine(201, catalogA), productLine(204, catalogD)], stores);

        it('D up renumbers the whole store sequence', () => {
            expect(planMove(sorted, 204, 'up', stores, catalog)).toEqual([
                { productId: 4, storeOrder: 1 },
                { productId: 1, storeOrder: 2 },
                { productId: 2, storeOrder: 3 },
                { productId: 3, storeOrder: 4 }
            ]);
        });

        it('A down moves A after D', () => {
            expect(planMove(sorted, 201, 'down', stores, catalog)).toEqual([
                { productId: 2, storeOrder: 1 },
                { productId: 3, storeOrder: 2 },
                { productId: 4, storeOrder: 3 },
                { productId: 1, storeOrder: 4 }
            ]);
        });

        it('returns null at the top and bottom listed lines', () => {
            expect(planMove(sorted, 201, 'up', stores, catalog)).toBeNull();
            expect(planMove(sorted, 204, 'down', stores, catalog)).toBeNull();
            expect(canMove(sorted, 201, 'up', stores, catalog)).toBe(false);
            expect(canMove(sorted, 204, 'up', stores, catalog)).toBe(true);
        });
    });

    it('returns only the entries that change', () => {
        const sorted = sortGroceryLines([productLine(202, catalogB), productLine(203, catalogC)], stores);
        expect(planMove(sorted, 203, 'up', stores, catalog)).toEqual([
            { productId: 3, storeOrder: 2 },
            { productId: 2, storeOrder: 3 }
        ]);
    });

    it('targets the previous same-store line, skipping other stores', () => {
        const sorted = sortGroceryLines([aldiBreadLine, costcoRiceLine, aldiMilkLine], stores);
        expect(ids(sorted)).toEqual([aldiMilkLine.id, costcoRiceLine.id, aldiBreadLine.id]);
        expect(planMove(sorted, aldiBreadLine.id, 'up', stores, [aldiMilk, aldiBread, costcoRice])).toEqual([
            { productId: aldiBread.id, storeOrder: 1 },
            { productId: aldiMilk.id, storeOrder: 2 }
        ]);
        expect(planMove(sorted, costcoRiceLine.id, 'up', stores, [aldiMilk, aldiBread, costcoRice])).toBeNull();
    });

    it('treats a null storeOrder as differing and sorts it first', () => {
        const nut = makeProduct(51, 'Nut', 1, null);
        const apple = makeProduct(52, 'Apple', 1, 1);
        const bread = makeProduct(53, 'Bread', 1, 2);
        const sorted = sortGroceryLines([productLine(301, nut), productLine(303, bread)], stores);
        expect(planMove(sorted, 303, 'up', stores, [apple, bread, nut])).toEqual([
            { productId: 53, storeOrder: 1 },
            { productId: 51, storeOrder: 2 },
            { productId: 52, storeOrder: 3 }
        ]);
    });

    it('renumbers duplicate and fractional storeOrder values', () => {
        const apple = makeProduct(61, 'Apple', 1, 1);
        const bread = makeProduct(62, 'Bread', 1, 1);
        const cheese = makeProduct(63, 'Cheese', 1, 1.5);
        const sorted = sortGroceryLines([productLine(401, apple), productLine(403, cheese)], stores);
        expect(planMove(sorted, 403, 'up', stores, [cheese, bread, apple])).toEqual([
            { productId: 63, storeOrder: 1 },
            { productId: 61, storeOrder: 2 },
            { productId: 62, storeOrder: 3 }
        ]);
    });

    it('returns null for unordered lines', () => {
        const sorted = sortGroceryLines(allLines, stores);
        const products = [aldiMilk, aldiBread, costcoRice, looseBags, orphanSoap];
        for (const dir of ['up', 'down'] as const) {
            expect(planMove(sorted, orphanSoapLine.id, dir, stores, products)).toBeNull();
            expect(planMove(sorted, eggsLine.id, dir, stores, products)).toBeNull();
            expect(planMove(sorted, looseBagsLine.id, dir, stores, products)).toBeNull();
        }
    });

    it('returns null when the line or its neighbour is missing from the catalog', () => {
        const sorted = sortGroceryLines([aldiMilkLine, aldiBreadLine], stores);
        expect(planMove(sorted, aldiBreadLine.id, 'up', stores, [aldiMilk])).toBeNull();
        expect(planMove(sorted, aldiBreadLine.id, 'up', stores, [aldiBread])).toBeNull();
        expect(canMove(sorted, aldiBreadLine.id, 'up', stores, [aldiBread])).toBe(false);
    });

    it('returns null when the catalog puts either product in another store', () => {
        const sorted = sortGroceryLines([aldiMilkLine, aldiBreadLine], stores);
        const breadAtCostco = { ...aldiBread, store_id: 2 };
        const milkAtCostco = { ...aldiMilk, store_id: 2 };
        expect(planMove(sorted, aldiBreadLine.id, 'up', stores, [aldiMilk, breadAtCostco])).toBeNull();
        expect(planMove(sorted, aldiBreadLine.id, 'up', stores, [milkAtCostco, aldiBread])).toBeNull();
    });

    it('returns null when a stale list order makes the move a no-op', () => {
        // The list still has Milk above Bread; the catalog already has Bread first.
        const sorted = sortGroceryLines([aldiMilkLine, aldiBreadLine], stores);
        const catalogNow = [{ ...aldiBread, storeOrder: 1 }, { ...aldiMilk, storeOrder: 2 }];
        expect(planMove(sorted, aldiBreadLine.id, 'up', stores, catalogNow)).toBeNull();
        expect(canMove(sorted, aldiBreadLine.id, 'up', stores, catalogNow)).toBe(false);
    });

    it('returns null when the neighbour line is the same product', () => {
        const sorted = sortGroceryLines([aldiMilkLine, productLine(108, aldiMilk)], stores);
        expect(planMove(sorted, 108, 'up', stores, [aldiMilk])).toBeNull();
    });

    it('returns null for an unknown line id', () => {
        expect(planMove([], 999, 'up', stores, catalog)).toBeNull();
    });
});

describe('groceryAddMatches', () => {
    const milk = makeProduct(1, 'Milk', 1, 1);
    const oatMilk = makeProduct(2, 'Oat milk', null, null);
    const bread = makeProduct(3, 'Bread', 1, 2);
    const milkPowder: Ingredient = { id: 1, name: 'milk', qualifiers: ['powdered'] };
    const flour: Ingredient = { id: 4, name: 'flour' };
    const ingredientLine = (id: number, ingredient: Ingredient): GroceryListItem => ({
        id,
        product_id: null,
        ingredient_id: ingredient.id,
        qty: 1,
        unit: 'g',
        checked: false,
        source: 'manual',
        product: null,
        ingredient
    });

    it('matches products and ingredients by case-insensitive substring of their labels, sorted by label', () => {
        const matches = groceryAddMatches('MILK', [milk, oatMilk, bread], [milkPowder, flour], []);
        expect(matches.map(match => [match.kind, match.item.id])).toEqual([
            ['product', 1], ['ingredient', 1], ['product', 2]
        ]);
        expect(matches[1].label).toBe('milk (powdered)');
    });

    it('trims the search and returns nothing for a blank one', () => {
        expect(groceryAddMatches('   ', [milk], [flour], [])).toEqual([]);
        expect(groceryAddMatches('  bread ', [milk, bread], [flour], []).map(match => match.item.id)).toEqual([3]);
    });

    it('excludes listed items per kind, so a shared id never hides the other kind', () => {
        // Product 1 and Ingredient 1 share an id.
        const productListed = groceryAddMatches('milk', [milk], [milkPowder], [productLine(10, milk)]);
        expect(productListed.map(match => [match.kind, match.item.id])).toEqual([['ingredient', 1]]);
        const ingredientListed = groceryAddMatches('milk', [milk], [milkPowder], [ingredientLine(11, milkPowder)]);
        expect(ingredientListed.map(match => [match.kind, match.item.id])).toEqual([['product', 1]]);
    });

    it('caps the results at the limit', () => {
        const many = Array.from({ length: 10 }, (_unused, index) => makeProduct(100 + index, `Tea ${index}`, null, null));
        expect(groceryAddMatches('tea', many, [], [])).toHaveLength(8);
        expect(groceryAddMatches('tea', many, [], [], 3)).toHaveLength(3);
    });
});

describe('substitutesText', () => {
    const butter: Ingredient = { id: 1, name: 'butter', qualifiers: ['salted'] };
    const oil: Ingredient = { id: 2, name: 'oil' };
    const lard: Ingredient = { id: 3, name: 'lard' };
    const swap = (recipeTitle: string, substitute: Ingredient, more: Partial<GrocerySwap> = {}): GrocerySwap => ({
        recipe_id: 1, recipeTitle, qty: 100, unit: 'g', substitute, substituteQty: 75, substituteUnit: 'mL', times: 1, ...more
    });

    it('names the substitute, the recipe and both amounts', () => {
        expect(substitutesText({ ingredient: butter, swaps: [swap('Cake', oil)], buyNone: true })).toBe(
            'You have oil, which can replace the butter (salted) in Cake (75 mL for 100 g). '
            + 'Then you need not buy butter (salted) for these meals.'
        );
    });

    it('groups recipes by substitute, and says when some must still be bought', () => {
        const swaps = [
            swap('Cake', oil, { times: 2 }),
            swap('Pie', lard, { qty: 3, unit: null, substituteQty: 2, substituteUnit: 'ea' }),
            swap('Bread', oil, { qty: 2, unit: 'cup', substituteQty: 0.001 })
        ];
        expect(substitutesText({ ingredient: butter, swaps, buyNone: false })).toBe(
            'You have oil, which can replace the butter (salted) in Cake (75 mL for 100 g, each of 2 times) '
            + 'and Bread (<0.01 mL for 2 cups); and lard, which can replace it in Pie (2x for 3). '
            + 'Still buy butter (salted) for the rest.'
        );
    });
});
