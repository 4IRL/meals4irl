import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import RecipePanelHeader from '@/components/MealPlanner/RecipePanel/RecipePanelHeader';

describe('RecipePanelHeader', () => {
    it('calls onEdit when the Edit button is clicked', async () => {
        const onEdit = vi.fn();
        render(
            <RecipePanelHeader
                hidePanel={vi.fn()}
                changeMeal={vi.fn()}
                toggleCanonical={vi.fn()}
                showCanonical={false}
                recipeTitle="Baked Cod"
                onEdit={onEdit}
                saving={false}
            />
        );

        await userEvent.click(screen.getByRole('button', { name: 'Edit recipe' }));

        expect(onEdit).toHaveBeenCalledTimes(1);
    });
});
