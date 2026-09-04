import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CanonicalView from '@/components/MealPlanner/RecipePanel/CanonicalView';
import { recipesAPI } from '@/api/recipesAPI';

describe('CanonicalView', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('shows a loading state before the canonical text resolves', () => {
        vi.spyOn(recipesAPI, 'getRecipeCanonical').mockReturnValue(new Promise(() => {}));

        render(<CanonicalView recipeId={1} />);

        expect(screen.getByText('Loading canonical view…')).toBeInTheDocument();
    });

    it('renders the canonical text (preserving whitespace) once resolved', async () => {
        const canonical = 'Notes\n\nYields 2x loaves\n\nIngredients\n\n750g flour\n';
        vi.spyOn(recipesAPI, 'getRecipeCanonical').mockResolvedValue(canonical);

        render(<CanonicalView recipeId={7} />);

        const pre = await screen.findByText(/750g flour/);
        expect(pre.tagName).toBe('PRE');
        expect(pre.textContent).toBe(canonical);
    });

    it('fetches the canonical text for the given recipe id', async () => {
        const spy = vi
            .spyOn(recipesAPI, 'getRecipeCanonical')
            .mockResolvedValue('Notes\n');

        render(<CanonicalView recipeId={42} />);

        await waitFor(() => expect(spy).toHaveBeenCalledWith(42));
    });

    it('renders an error message when the fetch fails', async () => {
        vi.spyOn(recipesAPI, 'getRecipeCanonical').mockRejectedValue(
            new Error('HTTP error! status: 500')
        );

        render(<CanonicalView recipeId={9} />);

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('HTTP error! status: 500');
    });

    it('refetches when the recipe id changes', async () => {
        const spy = vi
            .spyOn(recipesAPI, 'getRecipeCanonical')
            .mockImplementation((id: number) => Promise.resolve(`recipe ${id}\n`));

        const { rerender } = render(<CanonicalView recipeId={1} />);
        expect(await screen.findByText(/recipe 1/)).toBeInTheDocument();

        rerender(<CanonicalView recipeId={2} />);
        expect(await screen.findByText(/recipe 2/)).toBeInTheDocument();
        expect(spy).toHaveBeenCalledWith(1);
        expect(spy).toHaveBeenCalledWith(2);
    });
});
