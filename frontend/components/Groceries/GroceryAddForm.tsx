import { FormEvent, useRef, useState } from 'react';

import { groceryAPI } from '@/api/groceryAPI';
import { ingredientLineUnitOptions } from '@/assets/constants';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { unitLabel } from '@/lib/format';
import { GroceryAddMatch, groceryAddMatches } from '@/lib/groceries';
import { GroceryListItem, Ingredient, IngredientLineUnit, Product } from '@/types/MealPlanTypes';

// Manual add over the catalog: search Products and Ingredients, pick one, give
// a quantity (and a unit for an ingredient) and add it as a line. Items already
// on the loaded (unchecked) list are not offered (DD-19).

type GroceryAddFormProps = {
    products: Product[];
    ingredients: Ingredient[];
    lines: GroceryListItem[];
    onAdded: () => void;
};

const TAP_TARGET = 'min-h-12 min-w-12';

const QTY_ERROR = 'Enter a quantity above 0.';

// Plain decimals only, so Number() never reads hex ('0x10') or exponents.
const DECIMAL_PATTERN = /^(\d+\.?\d*|\.\d+)$/;

// A pick goes stale when a reload lists its item or drops it from the catalog.
const isStillAddable = (
    match: GroceryAddMatch,
    products: Product[],
    ingredients: Ingredient[],
    lines: GroceryListItem[]
): boolean =>
    match.kind === 'product'
        ? products.some(product => product.id === match.item.id)
            && !lines.some(line => line.product_id === match.item.id)
        : ingredients.some(ingredient => ingredient.id === match.item.id)
            && !lines.some(line => line.ingredient_id === match.item.id);

const GroceryAddForm = ({ products, ingredients, lines, onAdded }: GroceryAddFormProps) => {
    const [search, setSearch] = useState<string>('');
    const [picked, setPicked] = useState<GroceryAddMatch | null>(null);
    const [qty, setQty] = useState<string>('1');
    const [unit, setUnit] = useState<IngredientLineUnit>('g');
    const [adding, setAdding] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    // Blocks a second submit before the disabled state renders (U6).
    const addingRef = useRef(false);

    // Derived on render, so a stale pick drops back to the search (DD-19).
    const selected = picked && isStillAddable(picked, products, ingredients, lines) ? picked : null;
    const matches = selected ? [] : groceryAddMatches(search, products, ingredients, lines);

    const changeSearch = (value: string) => {
        setSearch(value);
        setPicked(null);
        setError(null);
    };

    const pick = (match: GroceryAddMatch) => {
        setPicked(match);
        setSearch(match.label);
        setQty('1');
        setUnit(match.kind === 'ingredient' ? match.item.massUnit ?? 'g' : 'g');
        setError(null);
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!selected || addingRef.current) return;
        const trimmedQty = qty.trim();
        const parsedQty = Number(trimmedQty);
        // Blank, non-decimal and non-finite ('1e999') input is rejected (U16).
        if (!DECIMAL_PATTERN.test(trimmedQty) || !Number.isFinite(parsedQty) || parsedQty <= 0) {
            setError(QTY_ERROR);
            return;
        }
        addingRef.current = true;
        setAdding(true);
        setError(null);
        try {
            await groceryAPI.createGroceryItem(
                selected.kind === 'product'
                    ? { product_id: selected.item.id, qty: parsedQty }
                    : { ingredient_id: selected.item.id, qty: parsedQty, unit }
            );
            setSearch('');
            setPicked(null);
            setQty('1');
            // Close the phone keyboard (U11).
            (document.activeElement as HTMLElement | null)?.blur();
            onAdded();
        } catch (err) {
            console.error('Add grocery item error:', err);
            setError(err instanceof Error ? err.message : 'Failed to add the item');
        } finally {
            addingRef.current = false;
            setAdding(false);
        }
    };

    const qtyLabel = selected?.kind === 'product' ? 'Containers' : 'Quantity';

    return (
        <div className="mb-4">
            <label htmlFor="grocery-add-search" className={labelClasses}>
                Add an item
            </label>
            <input
                id="grocery-add-search"
                type="search"
                autoComplete="off"
                className={inputClasses}
                placeholder="product or ingredient"
                value={search}
                disabled={adding}
                onChange={event => changeSearch(event.target.value)}
            />
            {!selected && search.trim() !== '' && (
                matches.length === 0 ? (
                    <p className="text-sm text-gray-400 mt-2">No matches.</p>
                ) : (
                    <ul aria-label="Matches" className="mt-2 divide-y divide-gray-700">
                        {matches.map(match => (
                            <li key={`${match.kind}-${match.item.id}`}>
                                <button
                                    type="button"
                                    className="w-full min-h-12 flex items-center justify-between gap-2 text-left py-2 px-1 hover:bg-gray-700 rounded"
                                    onClick={() => pick(match)}
                                >
                                    <span className="min-w-0 [overflow-wrap:anywhere]">{match.label}</span>{' '}
                                    <span className="text-xs text-gray-400">
                                        {match.kind === 'product' ? 'Product' : 'Ingredient'}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )
            )}
            {selected && (
                <form noValidate className="mt-2 flex flex-wrap items-end gap-2" onSubmit={handleSubmit}>
                    <div className="w-28">
                        <label htmlFor="grocery-add-qty" className={labelClasses}>
                            {qtyLabel}
                        </label>
                        <input
                            id="grocery-add-qty"
                            type="text"
                            inputMode="decimal"
                            className={inputClasses}
                            value={qty}
                            disabled={adding}
                            onChange={event => setQty(event.target.value)}
                        />
                    </div>
                    {selected.kind === 'ingredient' && (
                        <div className="w-28">
                            <label htmlFor="grocery-add-unit" className={labelClasses}>
                                Unit
                            </label>
                            <select
                                id="grocery-add-unit"
                                className={inputClasses}
                                value={unit}
                                disabled={adding}
                                onChange={event => setUnit(event.target.value as IngredientLineUnit)}
                            >
                                {ingredientLineUnitOptions.map(option => (
                                    <option key={option} value={option}>
                                        {unitLabel(option)}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    <button
                        type="submit"
                        disabled={adding}
                        className={`${TAP_TARGET} px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40`}
                    >
                        Add
                    </button>
                </form>
            )}
            {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
        </div>
    );
};

export default GroceryAddForm;
