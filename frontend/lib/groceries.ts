import { GroceryListItem, GrocerySubstitutes, GrocerySwap, Ingredient, Product, Store } from '@/types/MealPlanTypes';
import { formatRecipeAmount, formatRecipeQty } from '@/lib/format';
import { ingredientOptionLabel } from '@/lib/ingredients';
import { productLabel } from '@/lib/products';

// Pure ordering helpers for the Groceries tab. Section 1 ("unordered") holds
// ingredient-only lines and product lines with no known store, sorted by name;
// section 2 holds store lines interleaved by (storeOrder ?? -Infinity, store
// name, product name, id). Keys are compared with < / >, never by subtraction:
// -Infinity - -Infinity is NaN, which breaks a comparator.

export type MoveDirection = 'up' | 'down';

export type StoreOrderUpdate = { productId: number; storeOrder: number };

type SortKey = number | string;

const compareKeys = (left: SortKey[], right: SortKey[]): number => {
    for (let index = 0; index < left.length; index++) {
        if (left[index] < right[index]) return -1;
        if (left[index] > right[index]) return 1;
    }
    return 0;
};

// null (and any non-finite value, which JSON can't carry anyway) sorts first.
const orderKey = (product: Product): number => {
    const storeOrder = product.storeOrder ?? -Infinity;
    return Number.isFinite(storeOrder) ? storeOrder : -Infinity;
};

export const LINE_QTY_ERROR = 'Enter a quantity above 0.';

// Plain decimals only, so Number() never reads hex ('0x10') or exponents.
const DECIMAL_PATTERN = /^(\d+\.?\d*|\.\d+)$/;

// A typed line quantity, or null when it is blank, not a plain decimal, not
// finite or not above 0 (U16).
export const parseLineQty = (text: string): number | null => {
    const trimmed = text.trim();
    const qty = Number(trimmed);
    return DECIMAL_PATTERN.test(trimmed) && Number.isFinite(qty) && qty > 0 ? qty : null;
};

export const groceryLineName = (line: GroceryListItem): string => {
    if (line.product) return productLabel(line.product);
    if (line.ingredient) return ingredientOptionLabel(line.ingredient);
    return `Item #${line.id}`;
};

// Whether a line is for the ingredient: its own line, or one of its Products'.
export const isLineFor = (line: GroceryListItem, ingredientId: number): boolean =>
    line.ingredient_id === ingredientId || line.product?.ingredient_id === ingredientId;

const swapText = ({ recipeTitle, qty, unit, substituteQty, substituteUnit, times }: GrocerySwap): string => {
    const replaced = unit === null ? formatRecipeQty(qty) : formatRecipeAmount(qty, unit);
    const each = times > 1 ? `, each of ${times} times` : '';
    return `${recipeTitle} (${formatRecipeAmount(substituteQty, substituteUnit)} for ${replaced}${each})`;
};

// "You have oil, which can replace the butter in Cake (75 mL for 100 g). ...":
// one ingredient's advice after a generate, with whether it must still be bought.
export const substitutesText = ({ ingredient, swaps, buyNone }: GrocerySubstitutes): string => {
    const name = ingredientOptionLabel(ingredient);
    const bySubstitute = new Map<number, GrocerySwap[]>();
    for (const swap of swaps) {
        bySubstitute.set(swap.substitute.id, [...(bySubstitute.get(swap.substitute.id) ?? []), swap]);
    }
    const parts = [...bySubstitute.values()].map((group, index) =>
        `${ingredientOptionLabel(group[0].substitute)}, which can replace ${index === 0 ? `the ${name}` : 'it'} in ${group.map(swapText).join(' and ')}`
    );
    const rest = buyNone ? `Then you need not buy ${name} for these meals.` : `Still buy ${name} for the rest.`;
    return `You have ${parts.join('; and ')}. ${rest}`;
};

// The line's store id, or null for ingredient lines, store-less products and
// store ids missing from `storeIds` (a store deleted since the list loaded).
export const lineStoreId = (line: GroceryListItem, storeIds: Set<number>): number | null => {
    const storeId = line.product?.store_id ?? null;
    return storeId !== null && storeIds.has(storeId) ? storeId : null;
};

export const sortGroceryLines = (lines: GroceryListItem[], stores: Store[]): GroceryListItem[] => {
    const storeNames = new Map(stores.map(store => [store.id, store.name]));
    const storeIds = new Set(storeNames.keys());
    const unordered: { line: GroceryListItem; key: SortKey[] }[] = [];
    const storeLines: { line: GroceryListItem; key: SortKey[] }[] = [];
    for (const line of lines) {
        const storeId = lineStoreId(line, storeIds);
        if (storeId === null || !line.product) {
            unordered.push({ line, key: [groceryLineName(line).toLowerCase(), line.id] });
        } else {
            storeLines.push({
                line,
                key: [orderKey(line.product), storeNames.get(storeId) ?? '', productLabel(line.product), line.id]
            });
        }
    }
    const byKey = (left: { key: SortKey[] }, right: { key: SortKey[] }) => compareKeys(left.key, right.key);
    return [...unordered.sort(byKey), ...storeLines.sort(byKey)].map(entry => entry.line);
};

// null = All. A store filter keeps the unordered section plus that store's lines.
export const filterGroceryLines = (
    sorted: GroceryListItem[],
    storeId: number | null,
    stores: Store[]
): GroceryListItem[] => {
    if (storeId === null) return sorted;
    const storeIds = new Set(stores.map(store => store.id));
    return sorted.filter(line => {
        const lineStore = lineStoreId(line, storeIds);
        return lineStore === null || lineStore === storeId;
    });
};

// The storeOrder writes for moving a line past its nearest same-store listed
// neighbour, or null when the move is impossible. The store's full catalog
// sequence (listed or not) is renumbered 1..n; only changed entries return.
export const planMove = (
    sorted: GroceryListItem[],
    lineId: number,
    direction: MoveDirection,
    stores: Store[],
    products: Product[]
): StoreOrderUpdate[] | null => {
    const storeIds = new Set(stores.map(store => store.id));
    const lineIndex = sorted.findIndex(line => line.id === lineId);
    if (lineIndex === -1) return null;
    const storeId = lineStoreId(sorted[lineIndex], storeIds);
    if (storeId === null) return null;

    const step = direction === 'up' ? -1 : 1;
    let neighbour: GroceryListItem | undefined;
    for (let index = lineIndex + step; index >= 0 && index < sorted.length; index += step) {
        if (lineStoreId(sorted[index], storeIds) === storeId) {
            neighbour = sorted[index];
            break;
        }
    }
    if (!neighbour) return null;

    const moved = products.find(product => product.id === sorted[lineIndex].product_id);
    const target = products.find(product => product.id === neighbour.product_id);
    if (!moved || !target || moved.id === target.id) return null;
    // A catalog that disagrees with the list's embedded store (a product moved
    // store since the list loaded) must never write across stores.
    if (moved.store_id !== storeId || target.store_id !== storeId) return null;

    const sequence = products
        .filter(product => product.store_id === storeId && product.id !== moved.id)
        .sort((left, right) =>
            compareKeys([orderKey(left), productLabel(left), left.id], [orderKey(right), productLabel(right), right.id])
        );
    const targetIndex = sequence.findIndex(product => product.id === target.id);
    sequence.splice(direction === 'up' ? targetIndex : targetIndex + 1, 0, moved);

    const updates = sequence.flatMap((product, index) =>
        product.storeOrder === index + 1 ? [] : [{ productId: product.id, storeOrder: index + 1 }]
    );
    // Empty only when the list's embedded order is stale against the catalog:
    // the move would change nothing, so report it as impossible.
    return updates.length > 0 ? updates : null;
};

export const canMove = (
    sorted: GroceryListItem[],
    lineId: number,
    direction: MoveDirection,
    stores: Store[],
    products: Product[]
): boolean => planMove(sorted, lineId, direction, stores, products) !== null;

export type GroceryAddMatch =
    | { kind: 'product'; item: Product; label: string }
    | { kind: 'ingredient'; item: Ingredient; label: string };

// The manual-add search: Products and Ingredients whose label contains the
// trimmed search (case-insensitive), sorted by label, at most `limit`. A blank
// search matches nothing. Items with a line in `lines` are excluded, with one
// id set per kind, since a Product and an Ingredient may share an id (DD-19).
export const groceryAddMatches = (
    search: string,
    products: Product[],
    ingredients: Ingredient[],
    lines: GroceryListItem[],
    limit = 8
): GroceryAddMatch[] => {
    const needle = search.trim().toLowerCase();
    if (!needle) return [];
    const listedProductIds = new Set(lines.flatMap(line => (line.product_id !== null ? [line.product_id] : [])));
    const listedIngredientIds = new Set(lines.flatMap(line => (line.ingredient_id !== null ? [line.ingredient_id] : [])));
    const candidates: GroceryAddMatch[] = [
        ...products
            .filter(product => !listedProductIds.has(product.id))
            .map(product => ({ kind: 'product' as const, item: product, label: productLabel(product) })),
        ...ingredients
            .filter(ingredient => !listedIngredientIds.has(ingredient.id))
            .map(ingredient => ({ kind: 'ingredient' as const, item: ingredient, label: ingredientOptionLabel(ingredient) }))
    ];
    return candidates
        .filter(candidate => candidate.label.toLowerCase().includes(needle))
        .map(candidate => ({ candidate, key: [candidate.label.toLowerCase(), candidate.kind, candidate.item.id] }))
        .sort((left, right) => compareKeys(left.key, right.key))
        .slice(0, limit)
        .map(entry => entry.candidate);
};
