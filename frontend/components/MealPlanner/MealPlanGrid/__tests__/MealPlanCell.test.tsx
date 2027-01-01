import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import MealPlanCell from '@/components/MealPlanner/MealPlanGrid/MealPlanCell';
import { Recipe, User } from '@/types/MealPlanTypes';

const RECIPE: Recipe = { id: 3, title: 'Baked Cod', recipe_kind_id: 1, abbreviation: 'BC' } as Recipe;

function renderCell(recipe: Recipe | null, leftover?: boolean, person?: User) {
    return render(
        <MealPlanCell
            handleCellClick={vi.fn()}
            dateWeekStartsWith={new Date(2026, 8, 6)}
            dayOffset={0}
            mealOfDay="Lunch"
            recipe={recipe}
            recipeKindColor="#3366ff"
            leftover={leftover}
            person={person}
        />,
    );
}

describe('MealPlanCell label', () => {
    it('shows the recipe title when the meal is not a leftover', () => {
        renderCell(RECIPE, false);

        expect(screen.getByText('Baked Cod')).toBeInTheDocument();
    });

    it('shows the recipe title when leftover is omitted', () => {
        renderCell(RECIPE);

        expect(screen.getByText('Baked Cod')).toBeInTheDocument();
    });

    it('labels a leftover with the abbreviation and LO', () => {
        renderCell(RECIPE, true);

        expect(screen.getByText('BC LO')).toBeInTheDocument();
        expect(screen.queryByText('Baked Cod')).not.toBeInTheDocument();
    });

    it.each([
        ['null', null],
        ['undefined', undefined],
        ['empty', ''],
    ])('falls back to the title when the abbreviation is %s', (_label, abbreviation) => {
        renderCell({ ...RECIPE, abbreviation }, true);

        expect(screen.getByText('Baked Cod LO')).toBeInTheDocument();
    });

    it("offers the abbreviation beside the title in one person's box only", () => {
        const { unmount } = renderCell(RECIPE);
        expect(screen.queryByText('BC')).not.toBeInTheDocument();
        unmount();

        renderCell(RECIPE, false, { id: 7, name: 'Sam' });
        expect(screen.getByText('Sam')).toBeInTheDocument();
        expect(screen.getByText('BC')).toBeInTheDocument();
        expect(screen.getByTitle('Sam: Baked Cod')).toBeInTheDocument();
    });

    it('shows Add Meal when the slot has no recipe', () => {
        renderCell(null, true);

        expect(screen.getByText('Add Meal')).toBeInTheDocument();
    });
});
