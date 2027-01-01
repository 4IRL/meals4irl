import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import RecipePanel from '@/components/MealPlanner/RecipePanel/_RecipePanel';
import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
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
        const props = { hidePanel: vi.fn(), changeMeal: vi.fn(), getRecipeKindColor: () => '#3366ff', onEdit: vi.fn(), saving: false, error: null };

        const { rerender } = render(<RecipePanel {...props} recipe={RECIPE} />);
        await userEvent.click(screen.getByRole('button', { name: 'Show canonical view' }));
        await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));

        rerender(<RecipePanel {...props} recipe={{ ...RECIPE, title: 'Cod Bake' }} />);

        await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));

        // The lines are saved with the same id, title and abbreviation (F38).
        const recipeIngredients = [{ id: 1, order: 0, ingredient_id: 1, qty: 2, unit: 'g', ingredient: { id: 1, name: 'cod' } }];
        rerender(<RecipePanel {...props} recipe={{ ...RECIPE, title: 'Cod Bake', recipeIngredients }} />);
        await waitFor(() => expect(spy).toHaveBeenCalledTimes(3));
        rerender(<RecipePanel {...props} recipe={{ ...RECIPE, title: 'Cod Bake', recipeIngredients: [{ ...recipeIngredients[0], qty: 3 }] }} />);
        await waitFor(() => expect(spy).toHaveBeenCalledTimes(4));
    });
});

describe('RecipePanel units', () => {
    const flour = { id: 1, name: 'flour', density: 120, massUnit: 'g', volumeUnit: 'cup' } as const;
    const DOUGH: Recipe = {
        ...RECIPE,
        recipeIngredients: [
            { id: 11, order: 0, ingredient_id: 1, qty: 6, unit: 'tbsp', ingredient: flour },
            { id: 12, order: 1, ingredient_id: 2, qty: 2, unit: 'tbsp', ingredient: { id: 2, name: 'salt' } },
            { id: 13, order: 2, ingredient_id: 1, qty: 0.5, unit: 'cup', ingredient: flour },
        ],
        instructions: [
            { order: 0, content: [{ t: 'text', v: 'Whisk ' }, { t: 'ref', ri_id: 11 }, { t: 'text', v: ', ' }, { t: 'ref', ri_id: 12 }, { t: 'text', v: ', few turns of pepper' }] },
            { order: 1, content: [{ t: 'text', v: 'Dust with ' }, { t: 'ref', ri_id: 11, qty: 1, unit: 'tbsp' }, { t: 'text', v: '.' }] },
        ],
    };
    const PER_UNIT: Record<string, number> = { tbsp: 14.7868, tsp: 4.92892, cup: 236.588, mL: 1, L: 1000 };
    const props = { hidePanel: vi.fn(), changeMeal: vi.fn(), getRecipeKindColor: () => '#3366ff', onEdit: vi.fn(), saving: false, error: null };
    const linesOf = () => screen.getAllByRole('listitem').map(item => item.textContent);

    const pick = async (line: HTMLElement, id: number, name: string, unit: string) => {
        await userEvent.click(within(line).getByTestId(`ingredient-unit-${id}`));
        await userEvent.selectOptions(screen.getByLabelText(`Unit for ${name}`), unit);
    };

    const stubConvert = () => vi.spyOn(ingredientsAPI, 'convertIngredientUnit').mockImplementation(async (id, qty, fromUnit, toUnit) =>
        ({ ingredient_id: id, qty, fromUnit, toUnit, convertedQty: qty * PER_UNIT[fromUnit] / PER_UNIT[toUnit] }));

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('shows a unit picked in the ingredient list everywhere the ingredient is used, to two decimals', async () => {
        stubConvert();
        render(<RecipePanel {...props} recipe={DOUGH} />);
        expect(linesOf()).toEqual([
            '6 tbsp flour', '2 tbsp salt', '0.5 cup flour',
            'Whisk 6 tbsp flour, 2 tbsp salt, few turns of pepper', 'Dust with 1 tbsp flour.',
        ]);

        await pick(screen.getAllByRole('listitem')[0], 11, 'flour', 'tsp');

        await waitFor(() => expect(linesOf()).toEqual([
            '18 tsp flour', '2 tbsp salt', '24 tsp flour',
            'Whisk 18 tsp flour, 2 tbsp salt, few turns of pepper', 'Dust with 3 tsp flour.',
        ]));
    });

    it('a unit picked in a step changes the ingredient list too, always from the stored amount', async () => {
        const convert = stubConvert();
        render(<RecipePanel {...props} recipe={DOUGH} />);

        await pick(screen.getAllByRole('listitem')[4], 11, 'flour', 'L');
        await waitFor(() => expect(linesOf()[4]).toBe('Dust with 0.01 L flour.'));
        expect(linesOf()[0]).toBe('0.09 L flour');

        await pick(screen.getAllByRole('listitem')[0], 11, 'flour', 'tbsp');
        await waitFor(() => expect(linesOf()[0]).toBe('6 tbsp flour'));
        expect(linesOf()[4]).toBe('Dust with 1 tbsp flour.');
        expect(convert.mock.calls.every(([, , fromUnit]) => fromUnit !== 'L')).toBe(true);
    });

    it('changes nothing when one of the conversions fails', async () => {
        vi.spyOn(ingredientsAPI, 'convertIngredientUnit').mockImplementation(async (id, qty, fromUnit, toUnit) => {
            if (qty === 1) throw new APIError('Conversion failed', 400);
            return { ingredient_id: id, qty, fromUnit, toUnit, convertedQty: 99 };
        });
        render(<RecipePanel {...props} recipe={DOUGH} />);

        await pick(screen.getAllByRole('listitem')[0], 11, 'flour', 'tsp');

        expect(await screen.findByText('Conversion failed')).toBeInTheDocument();
        expect(linesOf()[2]).toBe('0.5 cup flour');
        expect(linesOf()[4]).toBe('Dust with 1 tbsp flour.');
    });
});
