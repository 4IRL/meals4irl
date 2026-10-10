import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import CreateRecipeModal from '@/components/MealPlanner/CreateRecipeModal/_CreateRecipeModal';
import { RecipeKind } from '@/types/MealPlanTypes';
import { recipesAPI } from '@/api/recipesAPI';
import { getCloseButton } from '@/test-utils/modalQueries';

vi.mock('@/api/recipesAPI', () => ({
    recipesAPI: { getRecipes: vi.fn(), createRecipe: vi.fn() },
}));

const getRecipes = vi.mocked(recipesAPI.getRecipes);
const createRecipe = vi.mocked(recipesAPI.createRecipe);

const RECIPE_KINDS: RecipeKind[] = [{ id: 1, name: 'Fish', color: '#3366ff' }];

let setShowCreateRecipeModal: Mock<(show: boolean) => void>;
let fetchRecipes: Mock<() => void>;

function renderModal() {
    return render(
        <CreateRecipeModal
            setShowCreateRecipeModal={setShowCreateRecipeModal}
            fetchRecipes={fetchRecipes}
            recipeKinds={RECIPE_KINDS}
        />,
    );
}

// The recipe-kind select is `required`, so the form will not submit until it is set.
async function fillRequiredFields() {
    await userEvent.type(screen.getByRole('textbox'), 'Baked Cod');
    await userEvent.selectOptions(screen.getByRole('combobox'), '1');
}

beforeEach(() => {
    vi.clearAllMocks();
    setShowCreateRecipeModal = vi.fn();
    fetchRecipes = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('CreateRecipeModal submit spinner', () => {
    // Regression: setLoading(false) used to sit inside the try, so a rejected
    // request left the button disabled and spinning permanently.
    it('re-enables the submit button after the create request fails', async () => {
        getRecipes.mockRejectedValue(new Error('Network request failed'));

        renderModal();
        await fillRequiredFields();
        const submitButton = screen.getByRole('button', { name: 'Add Recipe' });
        await userEvent.click(submitButton);

        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
        expect(setShowCreateRecipeModal).not.toHaveBeenCalled();
    });

    it('disables the button and shows the spinner while the request is in flight', async () => {
        let rejectGetRecipes: (reason: Error) => void = () => undefined;
        getRecipes.mockReturnValue(new Promise((_resolve, reject) => { rejectGetRecipes = reject; }));

        renderModal();
        await fillRequiredFields();
        const submitButton = screen.getByRole('button', { name: 'Add Recipe' });
        await userEvent.click(submitButton);

        expect(submitButton).toBeDisabled();
        expect(screen.getByRole('progressbar')).toBeInTheDocument();

        rejectGetRecipes(new Error('Network request failed'));

        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
});

describe('CreateRecipeModal dismiss controls', () => {
    // Regression: Cancel and the header X carried no type attribute, so inside
    // the <form> they defaulted to type="submit".
    it('closes without creating a recipe when Cancel is clicked', async () => {
        renderModal();
        await fillRequiredFields();

        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(getRecipes).not.toHaveBeenCalled();
        expect(createRecipe).not.toHaveBeenCalled();
        expect(setShowCreateRecipeModal).toHaveBeenCalledWith(false);
    });

    it('closes without creating a recipe when the header close button is clicked', async () => {
        renderModal();
        await fillRequiredFields();

        await userEvent.click(getCloseButton());

        expect(getRecipes).not.toHaveBeenCalled();
        expect(createRecipe).not.toHaveBeenCalled();
        expect(setShowCreateRecipeModal).toHaveBeenCalledWith(false);
    });
});
