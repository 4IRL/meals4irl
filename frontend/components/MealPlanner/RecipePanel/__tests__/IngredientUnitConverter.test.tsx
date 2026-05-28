import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import IngredientUnitConverter from '../IngredientUnitConverter';
import { RecipeIngredient } from '../../../../types/MealPlanTypes';

describe('IngredientUnitConverter — state isolation between instances', () => {
    it('changing one instance does not affect the other', async () => {
        const flour: RecipeIngredient = {
            id: 1,
            order: 1,
            ingredient_id: 1,
            qty: 2,
            unit: 'cup',
            ingredient: {
                id: 1,
                name: 'flour',
                qualifiers: ['all-purpose'],
                density: 0.5,
                massUnit: 'g',
                volumeUnit: 'mL',
            },
        };
        const water: RecipeIngredient = {
            id: 2,
            order: 2,
            ingredient_id: 2,
            qty: 1,
            unit: 'cup',
            ingredient: {
                id: 2,
                name: 'water',
                density: 0.5,
                massUnit: 'g',
                volumeUnit: 'mL',
            },
        };

        const user = userEvent.setup();

        render(
            <div>
                {[flour, water].map((ri) => (
                    <IngredientUnitConverter recipeIngredient={ri} key={ri.id} />
                ))}
            </div>
        );

        // Sanity: instance B starts with "1 cup".
        const flourBefore = screen.getByTestId('ingredient-unit-1');
        const waterBefore = screen.getByTestId('ingredient-unit-2');
        expect(flourBefore).toHaveTextContent('2 cup');
        expect(waterBefore).toHaveTextContent('1 cup');

        // Open instance A's dropdown and change its unit selection.
        await user.click(flourBefore);
        const flourSelect = await screen.findByLabelText('Unit for flour');
        await user.selectOptions(flourSelect, 'mL');

        // After the change, the dropdown closes and instance A re-renders.
        // Instance B (water) must still show its ORIGINAL qty + unit — proves
        // there is no state-sharing between IngredientUnitConverter instances.
        const waterAfter = screen.getByTestId('ingredient-unit-2');
        expect(waterAfter).toHaveTextContent('1 cup');
    });
});
