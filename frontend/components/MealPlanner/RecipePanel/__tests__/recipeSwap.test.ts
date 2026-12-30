import { describe, expect, it } from 'vitest';

import { swapRecipe } from '@/components/MealPlanner/RecipePanel/recipeSwap';
import type { InstructionSegment, Recipe } from '@/types/MealPlanTypes';

const butter = { id: 1, name: 'butter' };
const oil = { id: 2, name: 'oil' };
const CAKE: Recipe = {
    id: 1, title: 'Cake', recipe_kind_id: 1, lastAssigned: '2026-09-01',
    recipeIngredients: [
        { id: 11, order: 0, ingredient_id: 1, qty: 250, unit: 'g', modifiers: 'melted', ingredient: butter, substitutes: [{ ingredient: oil, qty: 200, unit: 'mL' }] },
        { id: 12, order: 1, ingredient_id: 1, qty: 5, unit: 'g', ingredient: butter },
    ],
    instructions: [{ order: 0, content: [
        { t: 'text', v: 'Mix ' },
        { t: 'ref', ri_id: 11 },
        { t: 'ref', ri_id: 11, qty: 100 },
        { t: 'ref', ri_id: 11, unit: 'cup' },
        { t: 'ref', ri_id: 12, qty: 1, unit: 'g' },
    ] }]
};
const content = (recipe: Recipe): InstructionSegment[] => recipe.instructions![0].content;

describe('swapRecipe', () => {
    it('is the recipe itself without swaps, or with one for a substitute that is gone', () => {
        expect(swapRecipe(CAKE, new Map())).toBe(CAKE);
        expect(swapRecipe(CAKE, new Map([[11, 9], [12, 2], [99, 2]]))).toBe(CAKE);
    });

    it('puts the substitute and its amount in the line, and leaves the other line of that ingredient', () => {
        const [first, second] = swapRecipe(CAKE, new Map([[11, 2]])).recipeIngredients!;
        expect(first).toMatchObject({ id: 11, ingredient_id: 2, ingredient: oil, qty: 200, unit: 'mL' });
        expect(first.modifiers).toBeUndefined();
        expect(second).toBe(CAKE.recipeIngredients![1]);
    });

    it('follows into a step that uses the whole line, and names what is replaced where a step has its own amount', () => {
        expect(content(swapRecipe(CAKE, new Map([[11, 2]])))).toEqual([
            { t: 'text', v: 'Mix ' },
            { t: 'ref', ri_id: 11 },
            { t: 'text', v: 'oil (in place of 100 g butter)' },
            { t: 'text', v: 'oil (in place of 250 cup butter)' },
            { t: 'ref', ri_id: 12, qty: 1, unit: 'g' },
        ]);
    });
});
