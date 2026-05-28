import { render, screen, within } from '@testing-library/react';
import InstructionsList from '../InstructionsList';
import { Recipe } from '../../../../types/MealPlanTypes';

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

        render(<InstructionsList recipe={recipe} />);

        const items = within(screen.getByRole('list')).getAllByRole('listitem');
        expect(items).toHaveLength(2);
    });

    it('renders gracefully when instructions is undefined', () => {
        const recipe: Recipe = {
            id: 2,
            title: 'No-instruction recipe',
            recipe_kind_id: 1,
            lastAssigned: '2025-01-01',
        };

        render(<InstructionsList recipe={recipe} />);

        const items = within(screen.getByRole('list')).queryAllByRole('listitem');
        expect(items).toHaveLength(0);
    });
});
