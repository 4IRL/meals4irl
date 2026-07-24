import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handleCellClick } from '../UIFunctions.tsx';
import { recipesAPI } from '../../../../apiServiceClasses/recipesAPI.ts';
import { Recipe } from '../../../../types/MealPlanTypes.ts';

// Mock the API module so getRecipe hydration is controllable per-test.
vi.mock('../../../../apiServiceClasses/recipesAPI.ts', () => ({
    recipesAPI: { getRecipe: vi.fn() },
}));

const lightweight = { id: 1, title: 'Sourdough Boule', recipe_kind_id: 3, lastAssigned: '' } as Recipe;
const hydrated = { ...lightweight, recipeIngredients: [], instructions: [] } as Recipe;

function makeSetters() {
    return {
        cellClickBool: true,
        setSelectedCell: vi.fn(),
        setCellClickBool: vi.fn(),
        setSelectedRecipe: vi.fn(),
        setShowRecipePanel: vi.fn(),
        setShowMealSelectionPanel: vi.fn(),
    };
}

// Flush pending microtasks so the getRecipe promise's .then/.catch runs.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('handleCellClick recipe hydration', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    it('shows the lightweight recipe immediately, then replaces it with the hydrated recipe', async () => {
        vi.mocked(recipesAPI.getRecipe).mockResolvedValue(hydrated);
        const setters = makeSetters();

        handleCellClick(setters, new Date('2026-01-01'), 'Breakfast', lightweight, '#fff');

        // Synchronous: panel opens off the lightweight list recipe.
        expect(setters.setSelectedRecipe).toHaveBeenNthCalledWith(1, lightweight);
        expect(setters.setShowRecipePanel).toHaveBeenCalledWith(true);
        expect(recipesAPI.getRecipe).toHaveBeenCalledWith(1);

        await flush();

        // After hydration resolves, the full recipe replaces the lightweight one.
        expect(setters.setSelectedRecipe).toHaveBeenCalledTimes(2);
        expect(setters.setSelectedRecipe).toHaveBeenNthCalledWith(2, hydrated);
    });

    it('leaves the lightweight recipe in place and does not crash when getRecipe rejects', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(recipesAPI.getRecipe).mockRejectedValue(new Error('network down'));
        const setters = makeSetters();

        handleCellClick(setters, new Date('2026-01-01'), 'Breakfast', lightweight, '#fff');

        expect(setters.setSelectedRecipe).toHaveBeenNthCalledWith(1, lightweight);

        await flush();

        // Only the initial lightweight set survived — no second (hydrated) call.
        expect(setters.setSelectedRecipe).toHaveBeenCalledTimes(1);
        expect(setters.setShowRecipePanel).toHaveBeenCalledWith(true);
    });
});
