import { useState } from 'react';

import { ingredientsAPI } from '@/api/ingredientsAPI';
import { countUnits, massUnitsWithoutX, volumeUnits } from '@/assets/constants';
import { normalizeUnit } from '@/lib/format';
import type { Ingredient, Recipe, RecipeIngredient, RefSegment } from '@/types/MealPlanTypes';

export type UnitOption = typeof massUnitsWithoutX[number] | typeof volumeUnits[number] | typeof countUnits[number];
type UnitFamily = 'mass' | 'volume' | 'count';

export interface Amount {
    qty: number;
    unit: UnitOption;
}

// The convertible families the backend knows. 'x' is how 'ea' is shown, so a
// recipe unit 'x' is normalized to 'ea' and joins the count family. 'ea'
// converts only to mass, through a per-'ea' density.
const unitFamilies: Readonly<Record<UnitFamily, readonly UnitOption[]>> = {
    mass: massUnitsWithoutX,
    volume: volumeUnits,
    count: countUnits,
};

// Returns the family containing `unit`, or undefined when it is in none.
function familyFor(unit: string): UnitFamily | undefined {
    return (Object.keys(unitFamilies) as UnitFamily[]).find((family) =>
        unitFamilies[family].some((member) => member === unit)
    );
}

// Only the targets the backend can actually convert to: the current unit's own
// family first (same-family conversions need no density), then the family the
// ingredient's density bridges to, only when one exists. A per-'ea' density
// bridges mass and count; any other density bridges mass and volume. Volume <->
// count is never bridged. A unit in no family gets no targets.
export function convertibleUnits({ density, volumeUnit }: Ingredient, unit: string): readonly UnitOption[] {
    const sameFamily = familyFor(unit);
    if (!sameFamily) return [];
    const bridgedFamily: UnitFamily = volumeUnit === countUnits[0] ? 'count' : 'volume';
    // Mass bridges to the density's denominator family, and that family back to mass.
    let bridgedTarget: UnitFamily | undefined;
    if (density && sameFamily === 'mass') {
        bridgedTarget = bridgedFamily;
    } else if (density && sameFamily === bridgedFamily) {
        bridgedTarget = 'mass';
    }
    return [...unitFamilies[sameFamily], ...(bridgedTarget ? unitFamilies[bridgedTarget] : [])];
}

// The amount as the recipe stores it: a step's own amount, else its ingredient line's.
// Null when neither has one ("pepper, to taste"). An amount without a unit ("2 egg") has the unit ''. The API sends null for a missing value.
export function storedAmount(line: RecipeIngredient, ref?: RefSegment): Amount | null {
    const qty = ref?.qty ?? line.qty;
    if (qty == null) return null;
    const unit = ref?.unit ?? line.unit;
    return { qty, unit: normalizeUnit(unit ?? '') as UnitOption };
}

const amountKey = (ingredientId: number, { qty, unit }: Amount): string => `${ingredientId}|${qty}|${unit}`;

export interface RecipeUnits {
    /** The stored amount in the unit the user picked for its ingredient, if any. */
    shownAmount: (ingredient: Ingredient, stored: Amount) => Amount;
    /** Shows every amount of the ingredient in `unit`. Rejects, changing nothing, if a conversion fails. */
    showIn: (ingredient: Ingredient, unit: UnitOption) => Promise<void>;
    isConverting: (ingredient: Ingredient) => boolean;
}

/**
 * The units the recipe's amounts are shown in. A pick covers the ingredient everywhere in the
 * recipe, lines and steps alike, and is never saved. Always converted from the stored amount, so
 * going from unit to unit adds no rounding error.
 */
export function useRecipeUnits(recipe: Recipe): RecipeUnits {
    const [shown, setShown] = useState<ReadonlyMap<string, Amount>>(new Map());
    const [converting, setConverting] = useState<ReadonlySet<number>>(new Set());

    const storedAmounts = (ingredientId: number): Map<string, Amount> => {
        const lines = (recipe.recipeIngredients ?? []).filter(line => line.ingredient.id === ingredientId);
        const refs = (recipe.instructions ?? [])
            .flatMap(step => step.content)
            .filter((segment): segment is RefSegment => segment.t === 'ref');
        const amounts = lines.flatMap(line =>
            [storedAmount(line), ...refs.filter(ref => ref.ri_id === line.id).map(ref => storedAmount(line, ref))]);
        return new Map(amounts.flatMap(amount => (amount ? [[amountKey(ingredientId, amount), amount]] : [])));
    };

    const showIn = async (ingredient: Ingredient, unit: UnitOption): Promise<void> => {
        setConverting(previous => new Set([...previous, ingredient.id]));
        try {
            const converted = await Promise.all([...storedAmounts(ingredient.id)]
                // An amount that has no way to the unit keeps its own.
                .filter(([, stored]) => convertibleUnits(ingredient, stored.unit).includes(unit))
                .map(async ([key, stored]): Promise<[string, Amount]> => {
                    if (stored.unit === unit) return [key, stored];
                    const result = await ingredientsAPI.convertIngredientUnit(ingredient.id, stored.qty, stored.unit, unit);
                    return [key, { qty: result.convertedQty, unit }];
                }));
            setShown(previous => new Map([...previous, ...converted]));
        } finally {
            setConverting(previous => new Set([...previous].filter(id => id !== ingredient.id)));
        }
    };

    return {
        shownAmount: (ingredient, stored) => shown.get(amountKey(ingredient.id, stored)) ?? stored,
        showIn,
        isConverting: ingredient => converting.has(ingredient.id),
    };
}
