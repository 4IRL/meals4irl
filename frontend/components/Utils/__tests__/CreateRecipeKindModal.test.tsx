import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import CreateRecipeKindModal from '@/components/Utils/CreateRecipeKindModal';
import { recipeKindsAPI } from '@/api/recipeKindsAPI';
import { getCloseButton } from '@/test-utils/modalQueries';

vi.mock('@/api/recipeKindsAPI', () => ({
    recipeKindsAPI: { getRecipeKinds: vi.fn(), createRecipeKind: vi.fn() },
}));

const getRecipeKinds = vi.mocked(recipeKindsAPI.getRecipeKinds);
const createRecipeKind = vi.mocked(recipeKindsAPI.createRecipeKind);

let setShowCreateRecipeKindModal: Mock<(show: boolean) => void>;

function renderModal() {
    return render(
        <CreateRecipeKindModal setShowCreateRecipeKindModal={setShowCreateRecipeKindModal} />,
    );
}

// The name input is `required`, so the form will not submit while it is empty.
async function fillRequiredFields() {
    await userEvent.type(screen.getByRole('textbox'), 'Fish');
}

beforeEach(() => {
    vi.clearAllMocks();
    setShowCreateRecipeKindModal = vi.fn();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('CreateRecipeKindModal submit spinner', () => {
    // Regression: setLoading(false) used to sit inside the try, so a rejected
    // request left the button disabled and spinning permanently.
    it('re-enables the submit button after the create request fails', async () => {
        getRecipeKinds.mockRejectedValue(new Error('Network request failed'));

        renderModal();
        await fillRequiredFields();
        const submitButton = screen.getByRole('button', { name: 'Add Recipe Kind' });
        await userEvent.click(submitButton);

        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
        expect(setShowCreateRecipeKindModal).not.toHaveBeenCalled();
    });

    it('disables the button and shows the spinner while the request is in flight', async () => {
        let rejectGetRecipeKinds: (reason: Error) => void = () => undefined;
        getRecipeKinds.mockReturnValue(new Promise((_resolve, reject) => { rejectGetRecipeKinds = reject; }));

        renderModal();
        await fillRequiredFields();
        const submitButton = screen.getByRole('button', { name: 'Add Recipe Kind' });
        await userEvent.click(submitButton);

        expect(submitButton).toBeDisabled();
        expect(screen.getByRole('progressbar')).toBeInTheDocument();

        rejectGetRecipeKinds(new Error('Network request failed'));

        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
});

describe('CreateRecipeKindModal dismiss controls', () => {
    // Regression: Cancel and the header X carried no type attribute, so inside
    // the <form> they defaulted to type="submit".
    it('closes without creating a recipe kind when Cancel is clicked', async () => {
        renderModal();
        await fillRequiredFields();

        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(getRecipeKinds).not.toHaveBeenCalled();
        expect(createRecipeKind).not.toHaveBeenCalled();
        expect(setShowCreateRecipeKindModal).toHaveBeenCalledWith(false);
    });

    it('closes without creating a recipe kind when the header close button is clicked', async () => {
        renderModal();
        await fillRequiredFields();

        await userEvent.click(getCloseButton());

        expect(getRecipeKinds).not.toHaveBeenCalled();
        expect(createRecipeKind).not.toHaveBeenCalled();
        expect(setShowCreateRecipeKindModal).toHaveBeenCalledWith(false);
    });
});
