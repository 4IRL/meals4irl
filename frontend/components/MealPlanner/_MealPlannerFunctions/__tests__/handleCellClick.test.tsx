import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handleCellClick } from '@/components/MealPlanner/_MealPlannerFunctions/UIFunctions';
import { recipesAPI } from '@/api/recipesAPI';
import { Recipe } from '@/types/MealPlanTypes';

// Mock the API module so getRecipe hydration is controllable per-test.
vi.mock('@/api/recipesAPI', () => ({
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

// Wait one macrotask so the getRecipe promise's .then/.catch has run.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('handleCellClick recipe hydration', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    });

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

    it('leaves the lightweight recipe in place and logs the failure under DEV when getRecipe rejects', async () => {
        vi.stubEnv('DEV', true);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const failure = new Error('network down');
        vi.mocked(recipesAPI.getRecipe).mockRejectedValue(failure);
        const setters = makeSetters();

        handleCellClick(setters, new Date('2026-01-01'), 'Breakfast', lightweight, '#fff');

        expect(setters.setSelectedRecipe).toHaveBeenNthCalledWith(1, lightweight);

        await flush();

        // Only the initial lightweight set survived — no second (hydrated) call.
        expect(setters.setSelectedRecipe).toHaveBeenCalledTimes(1);
        expect(setters.setShowRecipePanel).toHaveBeenCalledWith(true);
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith('Failed to load recipe details:', failure);
    });

    it('does not log the getRecipe rejection outside DEV', async () => {
        vi.stubEnv('DEV', false);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(recipesAPI.getRecipe).mockRejectedValue(new Error('network down'));
        const setters = makeSetters();

        handleCellClick(setters, new Date('2026-01-01'), 'Breakfast', lightweight, '#fff');

        expect(recipesAPI.getRecipe).toHaveBeenCalledWith(lightweight.id);

        await flush();

        expect(setters.setSelectedRecipe).toHaveBeenCalledTimes(1);
        expect(setters.setShowRecipePanel).toHaveBeenCalledWith(true);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
    });
});
