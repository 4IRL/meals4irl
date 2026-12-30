import { render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import InstructionsList from '@/components/MealPlanner/RecipePanel/InstructionsList';
import { useRecipeUnits } from '@/components/MealPlanner/RecipePanel/useRecipeUnits';
import { Recipe } from '@/types/MealPlanTypes';

const Instructions = ({ recipe }: { recipe: Recipe }) => <InstructionsList recipe={recipe} units={useRecipeUnits(recipe)} />;

describe('InstructionsList', () => {
    it('renders one <li> per instruction (not per ingredient)', () => {
        const recipe: Recipe = {
            id: 1,
            title: 'Two-step Recipe',
            recipe_kind_id: 1,
            lastAssigned: '2025-01-01',
            recipeIngredients: [
                { id: 11, order: 1, ingredient_id: 1, qty: 2, unit: 'cup', ingredient: { id: 1, name: 'flour', qualifiers: ['all-purpose'], density: 120, massUnit: 'g', volumeUnit: 'cup' } },
                { id: 12, order: 2, ingredient_id: 2, qty: 1, unit: 'cup', ingredient: { id: 2, name: 'water', density: 236, massUnit: 'g', volumeUnit: 'cup' } },
                { id: 13, order: 3, ingredient_id: 3, qty: 1, unit: 'tsp', ingredient: { id: 3, name: 'salt', qualifiers: ['kosher'], density: 4.8, massUnit: 'g', volumeUnit: 'tsp' } },
            ],
            instructions: [
                { order: 1, content: [{ t: 'text', v: 'Mix everything together.' }] },
                { order: 2, content: [{ t: 'text', v: 'Bake for 30 minutes.' }] },
            ],
        };

        render(<Instructions recipe={recipe} />);

        const items = within(screen.getByRole('list')).getAllByRole('listitem');
        expect(items).toHaveLength(2);
    });

    it('renders a resolved ref segment as an IngredientUnitConverter', () => {
        const recipe: Recipe = {
            id: 3,
            title: 'Ref Recipe',
            recipe_kind_id: 1,
            lastAssigned: '2025-01-01',
            recipeIngredients: [
                { id: 11, order: 1, ingredient_id: 1, qty: 2, unit: 'cup', ingredient: { id: 1, name: 'flour', qualifiers: ['all-purpose'], density: 120, massUnit: 'g', volumeUnit: 'cup' } },
            ],
            instructions: [
                { order: 1, content: [{ t: 'text', v: 'Add ' }, { t: 'ref', ri_id: 11 }, { t: 'text', v: ' to the bowl.' }] },
            ],
        };

        render(<Instructions recipe={recipe} />);

        // IngredientUnitConverter renders a `data-testid="ingredient-unit-<id>"`
        // node showing the resolved junction row's qty + unit.
        const converter = screen.getByTestId('ingredient-unit-11');
        expect(converter).toHaveTextContent('2 cups');
        // The step reads as one sentence, with the ingredient's name.
        expect(screen.getByRole('listitem').textContent).toBe('Add 2 cups flour to the bowl.');
    });

    it('renders a ref segment with qty/unit overrides using the override values', () => {
        const recipe: Recipe = {
            id: 5,
            title: 'Override Ref Recipe',
            recipe_kind_id: 1,
            lastAssigned: '2025-01-01',
            recipeIngredients: [
                { id: 11, order: 1, ingredient_id: 1, qty: 8, unit: 'cup', ingredient: { id: 1, name: 'flour', qualifiers: ['all-purpose'], density: 120, massUnit: 'g', volumeUnit: 'cup' } },
            ],
            instructions: [
                // The ref's qty 2 / unit tbsp must shadow the junction default (8 cups).
                { order: 1, content: [{ t: 'ref', ri_id: 11, qty: 2, unit: 'tbsp' }] },
            ],
        };

        render(<Instructions recipe={recipe} />);

        const converter = screen.getByTestId('ingredient-unit-11');
        expect(converter).toHaveTextContent('2 tbsp');
        expect(converter).not.toHaveTextContent('8 cups');
    });

    it('renders two refs to one line with their own amounts and distinct keys', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const recipe: Recipe = {
            id: 6,
            title: 'Double Ref Recipe',
            recipe_kind_id: 1,
            lastAssigned: '2025-01-01',
            recipeIngredients: [
                { id: 11, order: 1, ingredient_id: 1, qty: 3, unit: 'cup', ingredient: { id: 1, name: 'flour', qualifiers: ['all-purpose'], density: 120, massUnit: 'g', volumeUnit: 'cup' } },
            ],
            instructions: [
                // One step refs line 11 twice: a partial usage, then the remainder.
                {
                    order: 1,
                    content: [
                        { t: 'text', v: 'Add ' },
                        { t: 'ref', ri_id: 11, qty: 2, unit: 'cup' },
                        { t: 'text', v: ', then the remaining ' },
                        { t: 'ref', ri_id: 11, qty: 1, unit: 'cup' },
                        { t: 'text', v: '.' },
                    ],
                },
            ],
        };

        try {
            render(<Instructions recipe={recipe} />);

            const converters = screen.getAllByTestId('ingredient-unit-11');
            expect(converters).toHaveLength(2);
            expect(converters[0]).toHaveTextContent('2 cups');
            expect(converters[1]).toHaveTextContent('1 cup');

            const keyWarnings = consoleError.mock.calls.filter(call => call.some(argument => String(argument).includes('same key')));
            expect(keyWarnings).toEqual([]);
        } finally {
            consoleError.mockRestore();
        }
    });

    it('shows only the name of an ingredient that has no amount', () => {
        const recipe: Recipe = {
            id: 7,
            title: 'To-taste Recipe',
            recipe_kind_id: 1,
            lastAssigned: '2025-01-01',
            recipeIngredients: [
                { id: 11, order: 1, ingredient_id: 1, ingredient: { id: 1, name: 'pepper' } },
            ],
            instructions: [{ order: 1, content: [{ t: 'text', v: 'Season with ' }, { t: 'ref', ri_id: 11 }, { t: 'text', v: '.' }] }],
        };

        render(<Instructions recipe={recipe} />);

        expect(screen.getByRole('listitem').textContent).toBe('Season with pepper.');
    });

    it('renders an unresolved ref segment as a [missing ref N] fallback', () => {
        const recipe: Recipe = {
            id: 4,
            title: 'Dangling Ref Recipe',
            recipe_kind_id: 1,
            lastAssigned: '2025-01-01',
            recipeIngredients: [
                { id: 11, order: 1, ingredient_id: 1, qty: 2, unit: 'cup', ingredient: { id: 1, name: 'flour', density: 120, massUnit: 'g', volumeUnit: 'cup' } },
            ],
            instructions: [
                // ri_id 99 is not present in recipeIngredients (only id 11 exists).
                { order: 1, content: [{ t: 'ref', ri_id: 99 }] },
            ],
        };

        render(<Instructions recipe={recipe} />);

        expect(screen.getByText('[missing ref 99]')).toBeInTheDocument();
        // The resolved-ref converter must NOT render for the dangling id.
        expect(screen.queryByTestId('ingredient-unit-99')).not.toBeInTheDocument();
    });

    it('renders gracefully when instructions is undefined', () => {
        const recipe: Recipe = {
            id: 2,
            title: 'No-instruction recipe',
            recipe_kind_id: 1,
            lastAssigned: '2025-01-01',
        };

        render(<Instructions recipe={recipe} />);

        const items = within(screen.getByRole('list')).queryAllByRole('listitem');
        expect(items).toHaveLength(0);
    });
});
