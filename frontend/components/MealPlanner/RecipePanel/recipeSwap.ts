import { formatRecipeAmount } from '@/lib/format';
import type { InstructionSegment, Recipe, RecipeIngredient, RecipeSubstitute } from '@/types/MealPlanTypes';

import { storedAmount } from './useRecipeUnits';

// A cook's swaps while the recipe is open: line id to the ingredient id of the substitute used,
// or null for the recipe's own ingredient again. They are never sent or saved.
export type Swaps = ReadonlyMap<number, number | null>;

/** The line with the substitute and its amount in place of its own. */
export const withSubstitute = (line: RecipeIngredient, { ingredient, qty, unit }: RecipeSubstitute): RecipeIngredient => ({
    ...line,
    ingredient_id: ingredient.id,
    ingredient,
    qty: qty ?? undefined,
    unit: unit ?? undefined,
    // The prep note is about the line's own ingredient.
    modifiers: undefined
});

/**
 * The recipe as it is cooked with these swaps. A step that uses a whole line follows it. One with an
 * amount of its own ("half of the butter") does not say how much of the substitute that is, so it
 * names the amount replaced. A swap for a substitute the line no longer has is ignored.
 */
export const swapRecipe = (recipe: Recipe, swaps: Swaps): Recipe => {
    const swapped = new Map<number, { line: RecipeIngredient; substitute: RecipeSubstitute }>();
    for (const line of recipe.recipeIngredients ?? []) {
        const substitute = line.substitutes?.find(({ ingredient }) => ingredient.id === swaps.get(line.id));
        if (substitute) swapped.set(line.id, { line, substitute });
    }
    if (swapped.size === 0) return recipe;

    const swapSegment = (segment: InstructionSegment): InstructionSegment => {
        const swap = segment.t === 'ref' ? swapped.get(segment.ri_id) : undefined;
        if (segment.t !== 'ref' || !swap || (segment.qty == null && segment.unit == null)) return segment;
        const { line, substitute } = swap;
        const own = storedAmount(line, segment);
        const replaced = own ? `${formatRecipeAmount(own.qty, own.unit)} ${line.ingredient.name}` : line.ingredient.name;
        return { t: 'text', v: `${substitute.ingredient.name} (in place of ${replaced})` };
    };
    return {
        ...recipe,
        recipeIngredients: recipe.recipeIngredients?.map(line => {
            const swap = swapped.get(line.id);
            return swap ? withSubstitute(line, swap.substitute) : line;
        }),
        instructions: recipe.instructions?.map(step => ({ ...step, content: step.content.map(swapSegment) }))
    };
};
