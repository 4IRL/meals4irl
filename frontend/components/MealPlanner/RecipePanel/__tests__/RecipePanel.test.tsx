import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import RecipePanel from '@/components/MealPlanner/RecipePanel/_RecipePanel';
import { recipesAPI } from '@/api/recipesAPI';
import { Recipe } from '@/types/MealPlanTypes';

const RECIPE = { id: 1, title: 'Baked Cod', recipe_kind_id: 1, abbreviation: 'BC', lastAssigned: '2026-09-01' } as Recipe;

describe('RecipePanel canonical view', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    // DD-9: a save keeps the recipe id, so the canonical view must remount (and
    // refetch) when the title or abbreviation changes.
    it('refetches the canonical text after the recipe is renamed', async () => {
        const spy = vi.spyOn(recipesAPI, 'getRecipeCanonical').mockResolvedValue('text\n');
        const props = { hidePanel: vi.fn(), changeMeal: vi.fn(), getRecipeKindColor: () => '#3366ff', onEdit: vi.fn() };

        const { rerender } = render(<RecipePanel {...props} recipe={RECIPE} />);
        await userEvent.click(screen.getByRole('button', { name: 'Show canonical view' }));
        await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));

        rerender(<RecipePanel {...props} recipe={{ ...RECIPE, title: 'Cod Bake' }} />);

        await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    });
});
