import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import EditRecipeModal from '@/components/MealPlanner/EditRecipeModal/_EditRecipeModal';
import { Recipe, RecipeKind } from '@/types/MealPlanTypes';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import { APIError } from '@/api/baseAPI';
import { getCloseButton } from '@/test-utils/modalQueries';

vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipe: vi.fn(), updateRecipe: vi.fn() } }));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn() } }));

const SAVE_ID = expect.stringMatching(/^[0-9a-f]{32}$/);
const updateRecipe = vi.mocked(recipesAPI.updateRecipe);

const RECIPE_KINDS: RecipeKind[] = [{ id: 1, name: 'Fish', color: '#3366ff' }];
const RECIPE: Recipe = { id: 5, title: 'Baked Cod', recipe_kind_id: 1, abbreviation: 'BC', lastAssigned: '2026-09-01' };

let onClose: Mock<() => void>;
let fetchRecipes: Mock<() => void>;
let onRecipeSaved: Mock<(recipe: Recipe) => void>;

const renderModal = (recipe: Recipe = RECIPE) => render(
    <EditRecipeModal
        recipe={recipe}
        recipeKinds={RECIPE_KINDS}
        onClose={onClose}
        fetchRecipes={fetchRecipes}
        onRecipeSaved={onRecipeSaved}
    />,
);

const getTitleInput = () => screen.getByRole('textbox', { name: 'Recipe Title' });
const getAbbreviationInput = () => screen.getByRole('textbox', { name: /abbreviation/i });
const getKindSelect = () => screen.getByRole('combobox', { name: 'Recipe Kind' });
const getSaveButton = () => screen.getByRole('button', { name: 'Save' });

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(recipesAPI.getRecipe).mockResolvedValue(RECIPE);
    vi.mocked(ingredientsAPI.getIngredients).mockResolvedValue([]);
    onClose = vi.fn();
    fetchRecipes = vi.fn();
    onRecipeSaved = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('EditRecipeModal', () => {
    // The planner's idle reset skips while an aria-modal dialog is open.
    it('is a modal dialog with the recipe prefilled', () => {
        renderModal();

        expect(screen.getByRole('dialog', { name: 'Edit Recipe' })).toHaveAttribute('aria-modal', 'true');
        expect(getTitleInput()).toHaveValue('Baked Cod');
        expect(getAbbreviationInput()).toHaveValue('BC');
        expect(getKindSelect()).toHaveValue('1');
    });

    it('saves the trimmed title and hands the response to onRecipeSaved', async () => {
        const saved = { ...RECIPE, title: 'Cod Bake' };
        updateRecipe.mockResolvedValue(saved);

        renderModal();
        await userEvent.clear(getTitleInput());
        await userEvent.type(getTitleInput(), '  Cod Bake ');
        await userEvent.click(getSaveButton());

        await waitFor(() => expect(fetchRecipes).toHaveBeenCalled());
        expect(updateRecipe).toHaveBeenCalledWith(5, { title: 'Cod Bake', saveId: SAVE_ID });
        expect(onRecipeSaved.mock.calls[0][0]).toBe(saved);
        expect(onClose).toHaveBeenCalled();
    });

    it('sends a blank abbreviation when it is cleared', async () => {
        updateRecipe.mockResolvedValue({ ...RECIPE, abbreviation: null });

        renderModal();
        await userEvent.clear(getAbbreviationInput());
        await userEvent.click(getSaveButton());

        await waitFor(() => expect(updateRecipe).toHaveBeenCalledWith(5, { abbreviation: '', saveId: SAVE_ID }));
    });

    // Cancel and the X must carry type="button": inside the <form> they would submit otherwise.
    it('closes without saving from Cancel and the header X', async () => {
        renderModal();
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        await userEvent.click(getCloseButton());

        expect(onClose).toHaveBeenCalledTimes(2);
        expect(updateRecipe).not.toHaveBeenCalled();
    });

    it('disables its buttons and shows the spinner while the save is pending', async () => {
        updateRecipe.mockReturnValue(new Promise(() => {}));

        renderModal();
        const saveButton = getSaveButton();
        await userEvent.click(saveButton);

        expect(saveButton).toBeDisabled();
        expect(screen.getByRole('progressbar')).toBeInTheDocument();
        expect(getCloseButton()).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    });

    it('stays open with the backend error when the save fails, until the form is edited', async () => {
        updateRecipe.mockRejectedValue(new APIError('Recipe already exists.', 409));

        renderModal();
        await userEvent.click(getSaveButton());

        expect(await screen.findByText('Recipe already exists.')).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
        expect(fetchRecipes).not.toHaveBeenCalled();

        await userEvent.type(getTitleInput(), 's');
        expect(screen.queryByText('Recipe already exists.')).not.toBeInTheDocument();
    });

    // Regression: a rejected request once left the button disabled and spinning.
    it('re-enables Save after a request that got no answer', async () => {
        updateRecipe.mockRejectedValue(new Error('Network request failed'));

        renderModal();
        await userEvent.type(getTitleInput(), 's');
        await userEvent.click(getSaveButton());

        expect(await screen.findByText(/^Your changes are not all saved/)).toBeInTheDocument();
        expect(getSaveButton()).not.toBeDisabled();
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('rejects a blank title without sending a request', async () => {
        renderModal();
        await userEvent.clear(getTitleInput());
        await userEvent.type(getTitleInput(), '   ');
        await userEvent.click(getSaveButton());

        expect(screen.getByText('Enter a recipe title.')).toBeInTheDocument();
        expect(updateRecipe).not.toHaveBeenCalled();
    });

    it('rejects an unset recipe kind without sending a request', async () => {
        vi.mocked(recipesAPI.getRecipe).mockResolvedValue({ ...RECIPE, recipe_kind_id: 0 });
        renderModal({ ...RECIPE, recipe_kind_id: 0 });
        await userEvent.click(getSaveButton());

        expect(screen.getByText('Choose a recipe kind.')).toBeInTheDocument();
        expect(updateRecipe).not.toHaveBeenCalled();
    });
});
