import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import CreateRecipeModal from '@/components/MealPlanner/CreateRecipeModal/_CreateRecipeModal';
import { Recipe, RecipeKind } from '@/types/MealPlanTypes';
import { recipesAPI } from '@/api/recipesAPI';
import { APIError } from '@/api/baseAPI';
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

const getTitleInput = () => screen.getByRole('textbox', { name: 'Recipe Title' });
const getKindSelect = () => screen.getByRole('combobox', { name: 'Recipe Kind' });

// handleSubmit rejects an empty title and an unset kind before any request,
// so a submit that should reach the API fills both first.
async function fillRequiredFields() {
    await userEvent.type(getTitleInput(), 'Baked Cod');
    await userEvent.selectOptions(getKindSelect(), '1');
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
        expect(screen.getByText('Could not save the recipe.')).toBeInTheDocument();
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

describe('CreateRecipeModal abbreviation and save errors', () => {
    it('sends the typed abbreviation with the new recipe', async () => {
        getRecipes.mockResolvedValue([]);

        renderModal();
        await fillRequiredFields();
        await userEvent.type(screen.getByRole('textbox', { name: /abbreviation/i }), 'BC');
        await userEvent.click(screen.getByRole('button', { name: 'Add Recipe' }));

        await waitFor(() => expect(createRecipe).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Baked Cod', recipe_kind_id: 1, abbreviation: 'BC' }),
        ));
    });

    it('keeps the modal open and shows the error when the create request fails', async () => {
        getRecipes.mockResolvedValue([]);
        createRecipe.mockRejectedValue(new APIError('Recipe already exists.', 409));

        renderModal();
        await fillRequiredFields();
        await userEvent.click(screen.getByRole('button', { name: 'Add Recipe' }));

        expect(await screen.findByText('Recipe already exists.')).toBeInTheDocument();
        expect(setShowCreateRecipeModal).not.toHaveBeenCalledWith(false);

        await userEvent.type(getTitleInput(), 's');
        expect(screen.queryByText('Recipe already exists.')).not.toBeInTheDocument();
    });

    it('disables Close and Cancel while the save is pending', async () => {
        getRecipes.mockResolvedValue([]);
        createRecipe.mockReturnValue(new Promise(() => {}));

        renderModal();
        await fillRequiredFields();
        await userEvent.click(screen.getByRole('button', { name: 'Add Recipe' }));

        await waitFor(() => expect(createRecipe).toHaveBeenCalled());
        expect(getCloseButton()).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    });

    it('shows an error instead of closing when the title already exists', async () => {
        getRecipes.mockResolvedValue([{ id: 2, title: 'Baked Cod', recipe_kind_id: 1 } as Recipe]);

        renderModal();
        await fillRequiredFields();
        await userEvent.click(screen.getByRole('button', { name: 'Add Recipe' }));

        expect(await screen.findByText('Recipe already exists.')).toBeInTheDocument();
        expect(createRecipe).not.toHaveBeenCalled();
        expect(fetchRecipes).not.toHaveBeenCalled();
        expect(setShowCreateRecipeModal).not.toHaveBeenCalledWith(false);
    });

    it('rejects an empty or blank title without sending a request', async () => {
        renderModal();
        await userEvent.click(screen.getByRole('button', { name: 'Add Recipe' }));
        expect(screen.getByText('Enter a recipe title.')).toBeInTheDocument();

        await userEvent.type(getTitleInput(), '   ');
        await userEvent.selectOptions(getKindSelect(), '1');
        await userEvent.click(screen.getByRole('button', { name: 'Add Recipe' }));
        expect(screen.getByText('Enter a recipe title.')).toBeInTheDocument();

        expect(getRecipes).not.toHaveBeenCalled();
        expect(createRecipe).not.toHaveBeenCalled();
    });

    it('rejects an unset recipe kind without sending a request', async () => {
        renderModal();
        await userEvent.type(getTitleInput(), 'Baked Cod');
        await userEvent.click(screen.getByRole('button', { name: 'Add Recipe' }));

        expect(screen.getByText('Choose a recipe kind.')).toBeInTheDocument();
        expect(getRecipes).not.toHaveBeenCalled();
        expect(createRecipe).not.toHaveBeenCalled();
    });

    it('trims the title before saving', async () => {
        getRecipes.mockResolvedValue([]);

        renderModal();
        await userEvent.type(getTitleInput(), '  Baked Cod ');
        await userEvent.selectOptions(getKindSelect(), '1');
        await userEvent.click(screen.getByRole('button', { name: 'Add Recipe' }));

        await waitFor(() => expect(createRecipe).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Baked Cod' }),
        ));
    });
});
