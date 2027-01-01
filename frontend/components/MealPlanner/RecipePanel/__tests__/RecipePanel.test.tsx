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
            '6 tbsp flour', '2 tbsp salt', '0.5 cups flour',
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
        expect(linesOf()[2]).toBe('0.5 cups flour');
        expect(linesOf()[4]).toBe('Dust with 1 tbsp flour.');
    });
});

describe('RecipePanel substitutes', () => {
    const butter = { id: 1, name: 'butter', qualifiers: ['unsalted'] };
    const oil = { id: 2, name: 'oil', density: 0.9, massUnit: 'g', volumeUnit: 'mL' } as const;
    const lard = { id: 3, name: 'lard' };
    const CAKE: Recipe = {
        ...RECIPE,
        recipeIngredients: [
            { id: 11, order: 0, ingredient_id: 1, qty: 250, unit: 'g', ingredient: butter, substitutes: [{ ingredient: oil, qty: 200, unit: 'mL' }, { ingredient: lard, qty: null, unit: null }] },
            { id: 12, order: 1, ingredient_id: 4, qty: 1, unit: 'x', ingredient: { id: 4, name: 'egg' }, substitutes: [] },
        ],
        instructions: [
            { order: 0, content: [{ t: 'text', v: 'Melt ' }, { t: 'ref', ri_id: 11 }, { t: 'text', v: '.' }] },
            { order: 1, content: [{ t: 'text', v: 'Add ' }, { t: 'ref', ri_id: 11, qty: 100, unit: 'g' }, { t: 'text', v: '.' }] },
        ],
    };
    const props = { hidePanel: vi.fn(), changeMeal: vi.fn(), getRecipeKindColor: () => '#3366ff', onEdit: vi.fn(), saving: false, error: null };
    const lines = () => screen.getAllByRole('listitem');
    const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

    afterEach(() => { vi.restoreAllMocks(); });

    it('are hidden until asked for, and only offered by a line that has them', async () => {
        render(<RecipePanel {...props} recipe={CAKE} />);
        expect(screen.queryByText(/oil|lard/)).not.toBeInTheDocument();
        expect(within(lines()[1]).queryByRole('button')).not.toBeInTheDocument();

        await press('Substitutes for butter');
        const choices = within(screen.getByRole('group', { name: 'Use for butter' })).getAllByRole('button');
        expect(choices.map(choice => [choice.textContent, choice.getAttribute('aria-pressed')])).toEqual([
            ['250 g butter, unsaltedAs in the recipe', 'true'], ['200 mL oil', 'false'], ['lard', 'false'],
        ]);
    });

    it('swap in and back, in the line and the steps, without a request', async () => {
        const fetched = vi.spyOn(globalThis, 'fetch');
        render(<RecipePanel {...props} recipe={CAKE} />);
        await press('Substitutes for butter');
        await press('200 mL oil');

        expect(screen.getByRole('button', { name: '200 mL oil' })).toHaveAttribute('aria-pressed', 'true');
        expect(lines()[0]).toHaveTextContent(/^200 mL oil\s*in place of 250 g butter, unsalted/);
        expect(lines()[2]).toHaveTextContent('Melt 200 mL oil.');
        expect(lines()[3]).toHaveTextContent('Add oil (in place of 100 g butter).');

        await press('lard');
        expect(lines()[2]).toHaveTextContent('Melt lard.');
        await press(/As in the recipe/);
        expect(lines()[2]).toHaveTextContent('Melt 250 g butter.');
        expect(lines()[3]).toHaveTextContent('Add 100 g butter.');
        expect(screen.queryByText(/in place of/)).not.toBeInTheDocument();
        expect(fetched).not.toHaveBeenCalled();
    });

    it('take a unit of their own, which a swap back does not give to the recipe’s ingredient', async () => {
        vi.spyOn(ingredientsAPI, 'convertIngredientUnit').mockImplementation(async (id, qty, fromUnit, toUnit) =>
            ({ ingredient_id: id, qty, fromUnit, toUnit, convertedQty: 180 }));
        render(<RecipePanel {...props} recipe={CAKE} />);
        await press('Substitutes for butter');
        await press('200 mL oil');
        await userEvent.click(within(lines()[0]).getByTestId('ingredient-unit-11'));
        await userEvent.selectOptions(screen.getByLabelText('Unit for oil'), 'g');
        await waitFor(() => expect(lines()[2]).toHaveTextContent('Melt 180 g oil.'));
        await press(/As in the recipe/);
        expect(lines()[2]).toHaveTextContent('Melt 250 g butter.');
    });

    it('are not in the canonical view, which says so', async () => {
        vi.spyOn(recipesAPI, 'getRecipeCanonical').mockResolvedValue('# Cake');
        render(<RecipePanel {...props} recipe={CAKE} />);
        await press('Show canonical view');
        expect(await screen.findByText('# Cake')).toBeInTheDocument();
        expect(screen.queryByText(/without your substitutes/)).not.toBeInTheDocument();
        await press('Show structured view');
        await press('Substitutes for butter');
        await press('lard');
        await press('Show canonical view');
        expect(screen.getByText('This is the recipe as saved, without your substitutes.')).toBeInTheDocument();
        await press('Show structured view');
        expect(lines()[2]).toHaveTextContent('Melt lard.');
    });

    it('swaps end when the recipe is closed', async () => {
        const { unmount } = render(<RecipePanel {...props} recipe={CAKE} />);
        await press('Substitutes for butter');
        await press('lard');
        unmount();
        render(<RecipePanel {...props} recipe={CAKE} />);
        expect(lines()[2]).toHaveTextContent('Melt 250 g butter.');
    });
});
