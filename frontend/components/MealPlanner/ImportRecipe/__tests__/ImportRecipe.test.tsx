import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import { undefinedRecipeKindColor } from '@/assets/constants';
import ImportRecipe from '@/components/MealPlanner/ImportRecipe/_ImportRecipe';
import { draftLine, draftStep, recipeDraft } from '@/test-utils/recipeDraft';
import type { Ingredient, Recipe } from '@/types/MealPlanTypes';
import type { DraftSource, RecipeDraft } from '@/types/RecipeDraftTypes';

vi.mock('@/api/recipesAPI', () => ({
    recipesAPI: { draftRecipe: vi.fn(), draftRecipeFromUrl: vi.fn(), getRecipes: vi.fn(), createRecipe: vi.fn() },
}));
vi.mock('@/api/ingredientsAPI', () => ({
    ingredientsAPI: { getIngredients: vi.fn(), createIngredient: vi.fn() },
}));

const draftRecipe = vi.mocked(recipesAPI.draftRecipe);
const draftRecipeFromUrl = vi.mocked(recipesAPI.draftRecipeFromUrl);
const getRecipes = vi.mocked(recipesAPI.getRecipes);
const createRecipe = vi.mocked(recipesAPI.createRecipe);
const getIngredients = vi.mocked(ingredientsAPI.getIngredients);
const createIngredient = vi.mocked(ingredientsAPI.createIngredient);

const CATALOG: Ingredient[] = [
    { id: 1, name: 'flour', qualifiers: ['AP'], density: 0.5, massUnit: 'g', volumeUnit: 'mL' },
    { id: 2, name: 'salt' },
    { id: 3, name: 'olive oil' },
];
const KINDS = [{ id: 7, name: 'Bread', color: '#3366ff' }];
const SAVED: Recipe = { id: 50, title: 'Flatbread', lastAssigned: '2026-01-01', recipe_kind_id: 7 };

const FLOUR = draftLine({
    raw: '1 1/2 cups (180g) flour, AP', name: 'flour', qualifiers: ['AP'], qty: 180, unit: 'g',
    alt: { qty: 1.5, qtyMax: null, unit: 'cup', unitRaw: 'cups' }, ingredientId: 1,
});
const SALT = draftLine({ raw: '5 tsp salt', name: 'salt', qty: 5, unit: 'tsp', ingredientId: 2 });
const ZAATAR = draftLine({ raw: "1 tbsp za'atar, Sadaf", name: "za'atar", qualifiers: ['Sadaf'], qty: 1, unit: 'tbsp' });
const CLEAN = recipeDraft({ title: 'Flatbread', recipeIngredients: [SALT], instructions: [draftStep(['Add ', { line: 0 }, '.'])] });

const saveButton = () => screen.getByRole('button', { name: 'Save recipe' });

const renderReview = async (draft: RecipeDraft) => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    draftRecipe.mockResolvedValue(draft);
    render(<ImportRecipe recipeKinds={KINDS} onClose={onClose} onSaved={onSaved} />);
    await user.type(screen.getByRole('textbox'), 'recipe text');
    await user.click(screen.getByRole('button', { name: 'Read recipe' }));
    await screen.findByRole('heading', { name: 'Review recipe' });
    return { user, onClose, onSaved };
};
const chooseKind = (user: ReturnType<typeof userEvent.setup>) =>
    user.selectOptions(screen.getByLabelText('Recipe kind'), 'Bread');

beforeEach(() => {
    vi.resetAllMocks();
    getIngredients.mockResolvedValue(CATALOG);
    getRecipes.mockResolvedValue([]);
    createRecipe.mockResolvedValue(SAVED);
});

describe('recipe kind', () => {
    it('shows the color of the chosen kind', async () => {
        const { user } = await renderReview(CLEAN);
        const swatch = () => screen.getByTestId('kind-color').querySelector('[style*="28px"]');
        expect(swatch()).toHaveStyle({ background: undefinedRecipeKindColor });
        await chooseKind(user);
        expect(swatch()).toHaveStyle({ background: KINDS[0].color });
    });
});

describe('a link that lost its tracking', () => {
    const PASTED = 'https://youtu.be/abc?si=xyz';
    const SHORT = 'https://youtu.be/abc';
    const LINKED = recipeDraft({
        ...CLEAN,
        notes: `From ${PASTED}`,
        sources: [
            { kind: 'video', url: SHORT, label: null, originalUrl: PASTED },
            { kind: 'url', url: 'https://a.example/pie', label: null, originalUrl: null },
        ],
    });
    const notice = () => screen.getByRole('group', { name: 'Link to the video' });
    const savedNotes = () => createRecipe.mock.calls[0][0].notes;

    it('is opened by the user and confirmed before it can be saved', async () => {
        const { user } = await renderReview(LINKED);
        await chooseKind(user);
        const link = within(notice()).getByRole('link', { name: `${SHORT} (opens in a new tab)` });
        expect(link).toHaveAttribute('href', SHORT);
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        // Only the changed link asks.
        expect(screen.getAllByRole('link')).toHaveLength(1);
        expect(saveButton()).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(notice()).toHaveFocus();
        await user.click(within(notice()).getByRole('button', { name: `Confirm: ${SHORT} still works` }));
        await user.click(saveButton());
        await waitFor(() => expect(savedNotes()).toBe(`From ${SHORT}\n\nSource: https://a.example/pie`));
    });

    it('can be put back as it was pasted', async () => {
        const { user } = await renderReview(LINKED);
        await chooseKind(user);
        await user.click(within(notice()).getByRole('button', { name: `Use the pasted link: ${PASTED}` }));
        expect(within(notice()).getByRole('link')).toHaveAttribute('href', PASTED);
        expect(within(notice()).queryByRole('button', { name: /^Confirm/ })).not.toBeInTheDocument();
        expect(within(notice()).getByRole('button', { name: `Remove the tracking: ${PASTED}` })).toHaveFocus();
        expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(`From ${PASTED}`);
        await user.click(saveButton());
        await waitFor(() => expect(savedNotes()).toBe(`From ${PASTED}\n\nSource: https://a.example/pie`));
    });
});

describe('pasting', () => {
    it('asks for text, and keeps it when reading fails', async () => {
        const user = userEvent.setup();
        render(<ImportRecipe recipeKinds={KINDS} onClose={vi.fn()} onSaved={vi.fn()} />);
        await user.click(screen.getByRole('button', { name: 'Read recipe' }));
        expect(screen.getByRole('alert')).toHaveTextContent('Paste a recipe or a web address first.');
        expect(draftRecipe).not.toHaveBeenCalled();

        draftRecipe.mockRejectedValue(new TypeError('Failed to fetch'));
        await user.type(screen.getByRole('textbox'), 'Soup');
        await user.click(screen.getByRole('button', { name: 'Read recipe' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the recipe.');
        expect(screen.getByRole('textbox')).toHaveValue('Soup');
        expect(draftRecipe).toHaveBeenCalledWith('Soup');
    });

    it('says a text over the limit is too long instead of cutting it', async () => {
        const user = userEvent.setup();
        render(<ImportRecipe recipeKinds={KINDS} onClose={vi.fn()} onSaved={vi.fn()} />);
        const box = screen.getByRole('textbox');
        expect(box).not.toHaveAttribute('maxlength');
        fireEvent.change(box, { target: { value: 'a'.repeat(50_001) } });
        await user.click(screen.getByRole('button', { name: 'Read recipe' }));
        expect(screen.getByRole('alert')).toHaveTextContent('This text is too long: 50,001 characters, and the limit is 50,000.');
        expect(draftRecipe).not.toHaveBeenCalled();
        expect(box).toHaveValue('a'.repeat(50_001));

        // The backend counts characters, so 50,000 emoji (100,000 UTF-16 units) are allowed.
        draftRecipe.mockResolvedValue(CLEAN);
        fireEvent.change(box, { target: { value: '🍞'.repeat(50_000) } });
        await user.click(screen.getByRole('button', { name: 'Read recipe' }));
        expect(await screen.findByRole('heading', { name: 'Review recipe' })).toBeInTheDocument();
    });

    it('says so when no list was found', async () => {
        await renderReview(recipeDraft({ title: 'Soup' }));
        expect(screen.getByText(/No ingredients or no steps were found/)).toBeInTheDocument();
    });
});

describe('a web address', () => {
    const readAddress = async (address: string) => {
        const user = userEvent.setup();
        render(<ImportRecipe recipeKinds={KINDS} onClose={vi.fn()} onSaved={vi.fn()} />);
        await user.type(screen.getByRole('textbox'), address);
        await user.click(screen.getByRole('button', { name: 'Read recipe' }));
        return user;
    };

    it('has the server read the page, and is saved as the source', async () => {
        draftRecipeFromUrl.mockResolvedValue(recipeDraft({
            ...CLEAN,
            sources: [{ kind: 'url', url: 'https://cook.example/pie', label: 'Mara' } as DraftSource],
        }));
        const user = await readAddress('cook.example/pie');
        expect(await screen.findByRole('heading', { name: 'Review recipe' })).toBeInTheDocument();
        expect(draftRecipeFromUrl).toHaveBeenCalledWith('https://cook.example/pie');
        expect(draftRecipe).not.toHaveBeenCalled();
        await chooseKind(user);
        await user.click(saveButton());
        await waitFor(() => expect(createRecipe.mock.calls[0][0].notes).toBe('Source: Mara, https://cook.example/pie'));
    });

    it('stays in the box with the server’s message when the page gives no recipe', async () => {
        draftRecipeFromUrl.mockRejectedValue(new APIError('Paste the text instead.', 422));
        const user = await readAddress('https://cook.example/pie');
        expect(await screen.findByRole('alert')).toHaveTextContent('Paste the text instead.');
        expect(screen.getByRole('textbox')).toHaveValue('https://cook.example/pie');
        // The recipe's text takes its place.
        draftRecipe.mockResolvedValue(CLEAN);
        await user.clear(screen.getByRole('textbox'));
        await user.type(screen.getByRole('textbox'), 'Pie text');
        await user.click(screen.getByRole('button', { name: 'Read recipe' }));
        expect(await screen.findByRole('heading', { name: 'Review recipe' })).toBeInTheDocument();
        expect(draftRecipe).toHaveBeenCalledWith('Pie text');
    });

    it('says what a page without steps lacks, and goes back to the address', async () => {
        draftRecipeFromUrl.mockResolvedValue(recipeDraft({ title: 'Pie', recipeIngredients: [SALT] }));
        const user = await readAddress('https://cook.example/pie');
        expect(await screen.findByText(/recipe data has no ingredients or no steps/)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Back to the address' }));
        expect(screen.getByRole('alertdialog', { name: 'Go back to the address?' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Go back' }));
        expect(screen.getByRole('textbox')).toHaveValue('https://cook.example/pie');
    });

    it.each(['the Close button', 'Escape'])('stops waiting for a slow page on %s, and ignores its late answer', async way => {
        let answer: (draft: RecipeDraft) => void = () => {};
        draftRecipeFromUrl.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
        const user = await readAddress('https://cook.example/slow');
        expect(screen.getByRole('button', { name: 'Reading…' })).toBeDisabled();
        if (way === 'Escape') fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        else await user.click(screen.getByRole('button', { name: 'Close' }));
        // The usual question, since the box is not empty; staying gives the box back.
        await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
        expect(screen.getByRole('textbox')).toBeEnabled();
        await act(async () => answer(CLEAN));
        expect(screen.queryByRole('heading', { name: 'Review recipe' })).not.toBeInTheDocument();

        // A new read is not disturbed by one that was dropped.
        let fail: (error: Error) => void = () => {};
        draftRecipeFromUrl.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
        await user.click(screen.getByRole('button', { name: 'Read recipe' }));
        await user.click(screen.getByRole('button', { name: 'Close' }));
        await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
        draftRecipeFromUrl.mockResolvedValueOnce(recipeDraft({ ...CLEAN, title: 'The new one' }));
        await user.click(screen.getByRole('button', { name: 'Read recipe' }));
        await act(async () => fail(new APIError('late', 422)));
        expect(await screen.findByLabelText('Title')).toHaveValue('The new one');
        expect(screen.queryByText('late')).not.toBeInTheDocument();
    });

    it('shows HTML in a page’s text as plain characters', async () => {
        draftRecipeFromUrl.mockResolvedValue(recipeDraft({
            ...CLEAN,
            warnings: [{ code: 'SEVERAL_RECIPES', message: 'Not read: <img src="x">.', path: null }],
        }));
        await readAddress('https://cook.example/pie');
        expect(await screen.findByText('Not read: <img src="x">.')).toBeInTheDocument();
        expect(document.querySelector('img')).toBeNull();
    });
});

describe('reviewing and saving', () => {
    it('saves a clean draft once it has a kind', async () => {
        const { user, onSaved } = await renderReview(CLEAN);
        expect(screen.getByRole('status')).toHaveTextContent('1 left to check');
        expect(saveButton()).toBeDisabled();
        await chooseKind(user);
        expect(screen.getByRole('status')).toHaveTextContent('Ready to save');
        await user.click(saveButton());
        await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Flatbread'));
        expect(createRecipe).toHaveBeenCalledWith(expect.objectContaining({
            title: 'Flatbread',
            recipe_kind_id: 7,
            recipeIngredients: [{ ingredient_id: 2, order: 0, qty: 5, unit: 'tsp', modifiers: null }],
            instructions: [{
                order: 0, content: [
                    { t: 'text', v: 'Add ' }, { t: 'ref', ingredient_index: 0, qty: null, unit: null }, { t: 'text', v: '.' },
                ],
            }],
        }));
        expect(createIngredient).not.toHaveBeenCalled();
    });

    it('stays blocked until every warning, partial amount and unmatched line is settled', async () => {
        const { user } = await renderReview(recipeDraft({
            title: 'Flatbread',
            recipeIngredients: [FLOUR, ZAATAR],
            instructions: [draftStep(['Dust with ', { line: 0, qty: 30, unit: 'g' }, '.'])],
            warnings: [
                { code: 'ALT_MEASURE', message: 'two amounts', path: 'recipeIngredients[0]' },
                { code: 'UNMATCHED_INGREDIENT', message: 'no match', path: 'recipeIngredients[1]' },
                { code: 'REF_AMOUNT_RESTATED', message: "Step amount '30g' restates recipeIngredients[0] 'flour'", path: 'instructions[0]' },
            ],
        }));
        await chooseKind(user);
        expect(screen.getByRole('status')).toHaveTextContent('4 left to check');

        await user.click(screen.getByRole('button', { name: 'Confirm: store 180 g for ingredient 1' }));
        await user.click(screen.getByRole('button', { name: /^Confirm: Step amount '30g' restates ingredient 1/ }));
        await user.click(screen.getByRole('button', { name: 'Confirm: 30 g flour, AP in step 1' }));
        expect(screen.getByRole('status')).toHaveTextContent('1 left to check');
        expect(saveButton()).toBeDisabled();

        // The parser's reason is shown where the line is matched.
        expect(screen.getByRole('group', { name: 'Ingredient 2 match' })).toHaveTextContent('no match');
        const picker = screen.getByRole('combobox', { name: 'Pick an ingredient' });
        await user.type(picker, 'oli');
        await user.click(await screen.findByRole('option', { name: 'olive oil' }));
        expect(screen.getByText('Also kept in the prep note:')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Remove Sadaf' }));
        expect(screen.queryByText('Also kept in the prep note:')).not.toBeInTheDocument();
        expect(saveButton()).toBeEnabled();

        // Taking a confirmation back blocks saving again.
        await user.click(screen.getByRole('button', { name: 'Confirm: 30 g flour, AP in step 1' }));
        expect(saveButton()).toBeDisabled();
    });

    it('stores the other amount of a line when it is chosen', async () => {
        const { user } = await renderReview(recipeDraft({
            title: 'Flatbread', recipeIngredients: [FLOUR],
            instructions: [draftStep([{ line: 0, qty: 60, unit: 'g' }])],
        }));
        expect(screen.getByText(/1.5 cups is not saved; the recipe can still convert to it/)).toBeInTheDocument();
        await chooseKind(user);
        await user.click(screen.getByRole('radio', { name: '1.5 cups' }));
        expect(screen.getByLabelText('Amount in this step (cup)')).toHaveValue('0.5');
        await user.click(screen.getByRole('button', { name: 'Confirm: 0.5 cups flour, AP in step 1' }));
        await user.click(saveButton());
        await waitFor(() => expect(createRecipe).toHaveBeenCalled());
        expect(createRecipe.mock.calls[0][0]).toMatchObject({
            notes: null,
            recipeIngredients: [{ qty: 1.5, unit: 'cup' }],
            instructions: [{ content: [{ ingredient_index: 0, qty: 0.5, unit: 'cup' }] }],
        });
    });

    it('jumps to the first item left', async () => {
        const { user } = await renderReview(recipeDraft({ title: 'X', recipeIngredients: [ZAATAR] }));
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(screen.getByLabelText('Recipe kind')).toHaveFocus();
        await chooseKind(user);
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(screen.getByRole('group', { name: 'Ingredient 1 match' })).toHaveFocus();
    });

    it('asks before removing a line and names the steps that keep it as words', async () => {
        const { user } = await renderReview(CLEAN);
        await user.click(screen.getByRole('button', { name: 'Remove ingredient 1: salt' }));
        const dialog = screen.getByRole('alertdialog', { name: 'Remove ingredient?' });
        expect(dialog).toHaveTextContent('It is used in step 1, which will keep it as plain words.');
        await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
        expect(screen.getByText('Add 5tsp salt.')).toBeInTheDocument();
        expect(screen.getByText('No ingredients yet.')).toBeInTheDocument();
    });
});

describe('a match offered with words set aside', () => {
    const OFFERED = recipeDraft({
        ...CLEAN,
        recipeIngredients: [draftLine({
            raw: '5 tsp coarse salt, toasted', name: 'coarse salt', modifiers: 'toasted', qty: 5, unit: 'tsp',
            offer: { ingredientId: 2, name: 'salt', qualifiers: [], modifiers: 'coarse, toasted', setAside: ['coarse', 'toasted'] },
        })],
    });
    const match = () => screen.getByRole('group', { name: 'Ingredient 1 match' });
    const confirmName = 'Confirm: ingredient 1, “5 tsp coarse salt, toasted”, is salt, with “coarse”, “toasted” set aside';

    it('says what was set aside and is saved only after one tap', async () => {
        const { user } = await renderReview(OFFERED);
        await chooseKind(user);
        expect(match()).toHaveTextContent('Match to confirm: salt');
        expect(match()).toHaveTextContent('Set aside, now in the prep note: “coarse”, “toasted”');
        expect(screen.getByLabelText('Prep note (optional)')).toHaveValue('coarse, toasted');
        expect(screen.getByRole('status')).toHaveTextContent('1 left to check');
        expect(saveButton()).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(match()).toHaveFocus();
        await user.click(within(match()).getByRole('button', { name: confirmName }));
        expect(within(match()).getByRole('button', { name: confirmName })).toHaveFocus();
        expect(match()).toHaveTextContent('Matched to: salt');
        await user.click(saveButton());
        await waitFor(() => expect(createRecipe.mock.calls[0][0].recipeIngredients).toEqual([
            { ingredient_id: 2, order: 0, qty: 5, unit: 'tsp', modifiers: 'coarse, toasted' },
        ]));
    });

    it('can be turned down for a new ingredient, named as in the recipe', async () => {
        const { user } = await renderReview(OFFERED);
        await user.click(screen.getByRole('button', { name: 'Change the match of ingredient 1' }));
        expect(within(match()).getByLabelText('Pick an ingredient')).toHaveFocus();
        await user.click(within(match()).getByRole('button', { name: 'Create new ingredient' }));
        expect(screen.getByLabelText('New ingredient name')).toHaveValue('coarse salt');
        await user.click(screen.getByRole('button', { name: 'Use new ingredient' }));
        expect(match()).toHaveTextContent('New ingredient: coarse salt');
        expect(within(match()).queryByRole('button', { name: /^Confirm/ })).not.toBeInTheDocument();
        expect(screen.getByLabelText('Prep note (optional)')).toHaveValue('toasted');
    });
});

describe('new ingredients', () => {
    const planZaatar = async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByRole('button', { name: 'Create new ingredient' }));
        const qualifiers = screen.getByLabelText(/Qualifiers/);
        expect(qualifiers).toHaveValue('Sadaf');
        await user.clear(qualifiers);
        await user.click(screen.getByRole('button', { name: 'Use new ingredient' }));
    };

    it('creates one only on save, and not again when the save is retried', async () => {
        const { user, onSaved } = await renderReview(recipeDraft({ title: 'Flatbread', recipeIngredients: [ZAATAR] }));
        await chooseKind(user);
        await planZaatar(user);
        expect(screen.getByText(/New ingredient:/)).toHaveTextContent("New ingredient: za'atar");
        expect(createIngredient).not.toHaveBeenCalled();

        createIngredient.mockResolvedValue({ id: 90, name: "za'atar" });
        createRecipe.mockRejectedValueOnce(new APIError('Database is locked', 500));
        await user.click(saveButton());
        expect(await screen.findByRole('alert')).toHaveTextContent('Database is locked');
        await user.click(saveButton());
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(createIngredient).toHaveBeenCalledTimes(1);
        expect(createIngredient).toHaveBeenCalledWith({ name: "za'atar" });
        expect(createRecipe.mock.calls[1][0]).toMatchObject({
            recipeIngredients: [{ ingredient_id: 90, modifiers: 'Sadaf' }],
        });
    });

    it('links an ingredient that already exists instead of planning a duplicate', async () => {
        const { user } = await renderReview(recipeDraft({ recipeIngredients: [ZAATAR] }));
        await user.click(screen.getByRole('button', { name: 'Create new ingredient' }));
        const name = screen.getByLabelText('New ingredient name');
        await user.clear(name);
        await user.click(screen.getByRole('button', { name: 'Use new ingredient' }));
        expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.');
        await user.type(name, 'Salt');
        await user.clear(screen.getByLabelText(/Qualifiers/));
        await user.click(screen.getByRole('button', { name: 'Use new ingredient' }));
        expect(screen.getByText(/Matched to:/)).toHaveTextContent('Matched to: salt');
    });
});

describe('a title that is taken', () => {
    it('is reported beside the title before anything is written', async () => {
        getRecipes.mockResolvedValue([SAVED]);
        const { user } = await renderReview(recipeDraft({ title: 'Flatbread', recipeIngredients: [ZAATAR] }));
        await chooseKind(user);
        await user.click(screen.getByRole('button', { name: 'Create new ingredient' }));
        await user.click(screen.getByRole('button', { name: 'Use new ingredient' }));
        await user.click(saveButton());
        expect(await screen.findByRole('alert')).toHaveTextContent('You already have a recipe with this title.');
        const title = screen.getByLabelText('Title');
        expect(title).toHaveAttribute('aria-invalid', 'true');
        await waitFor(() => expect(title).toHaveFocus());
        expect(createIngredient).not.toHaveBeenCalled();
        expect(createRecipe).not.toHaveBeenCalled();
        await user.type(title, ' 2');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('is reported the same way when only the backend sees it (409)', async () => {
        createRecipe.mockRejectedValue(new APIError('Recipe already exists.', 409));
        const { user, onSaved } = await renderReview(CLEAN);
        await chooseKind(user);
        await user.click(saveButton());
        expect(await screen.findByRole('alert')).toHaveTextContent('You already have a recipe with this title.');
        expect(onSaved).not.toHaveBeenCalled();
    });
});

describe('a save whose answer never arrives', () => {
    const LOST = new TypeError('Failed to fetch');

    it('is recognized at once when the recipe did get saved', async () => {
        const { user, onSaved } = await renderReview(CLEAN);
        await chooseKind(user);
        createRecipe.mockRejectedValue(LOST);
        getRecipes.mockResolvedValueOnce([]).mockResolvedValue([SAVED]);
        await user.click(saveButton());
        await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Flatbread'));
        expect(createRecipe).toHaveBeenCalledTimes(1);
    });

    it('is recognized on the next try when the connection stays down, with no advice to rename', async () => {
        const { user, onSaved } = await renderReview(CLEAN);
        await chooseKind(user);
        createRecipe.mockRejectedValue(LOST);
        getRecipes.mockResolvedValueOnce([]).mockRejectedValueOnce(LOST).mockResolvedValue([SAVED]);
        await user.click(saveButton());
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('the recipe may already be saved');
        expect(alert).not.toHaveTextContent(/title/);
        await user.click(saveButton());
        await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Flatbread'));
        expect(createRecipe).toHaveBeenCalledTimes(1);
    });

    it('can be retried when the recipe was not saved', async () => {
        const { user, onSaved } = await renderReview(CLEAN);
        await chooseKind(user);
        createRecipe.mockRejectedValueOnce(LOST);
        await user.click(saveButton());
        expect(await screen.findByRole('alert')).toHaveTextContent('Your review is still here; try again.');
        await user.click(saveButton());
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(createRecipe).toHaveBeenCalledTimes(2);
    });

    it('says the earlier version is saved when the review was changed, even under a new title', async () => {
        const { user, onSaved } = await renderReview(CLEAN);
        await chooseKind(user);
        createRecipe.mockRejectedValueOnce(LOST);
        getRecipes.mockResolvedValueOnce([]).mockRejectedValueOnce(LOST).mockResolvedValue([SAVED]);
        await user.click(saveButton());
        await screen.findByRole('alert');
        await user.type(screen.getByLabelText('Title'), ' 2');
        await user.click(saveButton());
        expect(await screen.findByRole('alert')).toHaveTextContent('“Flatbread” was already saved when the connection dropped');
        expect(createRecipe).toHaveBeenCalledTimes(1);
        expect(onSaved).not.toHaveBeenCalled();

        // Knowing that, saving under the new title makes the second recipe the user asked for.
        await user.click(saveButton());
        await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Flatbread 2'));
        expect(createRecipe).toHaveBeenCalledTimes(2);
    });

    it('is not called unsaved when the import is closed', async () => {
        const { user, onClose } = await renderReview(CLEAN);
        await chooseKind(user);
        createRecipe.mockRejectedValueOnce(LOST);
        getRecipes.mockResolvedValueOnce([]).mockRejectedValueOnce(LOST).mockResolvedValue([SAVED]);
        await user.click(saveButton());
        await screen.findByRole('alert');
        await user.click(screen.getByRole('button', { name: 'Close' }));
        const question = screen.getByRole('alertdialog', { name: 'Discard this import?' });
        expect(question).toHaveTextContent('“Flatbread” may already be saved');
        expect(question).not.toHaveTextContent('has not been saved');
        await user.click(screen.getByRole('button', { name: 'Cancel' }));

        // Once a retry has found it, the question says so.
        await user.type(screen.getByLabelText('Title'), ' 2');
        await user.click(saveButton());
        await screen.findByText(/was already saved when the connection dropped/);
        await user.click(screen.getByRole('button', { name: 'Close' }));
        expect(screen.getByRole('alertdialog')).toHaveTextContent('“Flatbread” is already saved.');
        await user.click(screen.getByRole('button', { name: 'Discard' }));
        expect(onClose).toHaveBeenCalledWith(true);
    });

    it('is recognized when the first save finishes only during the retry (409)', async () => {
        const { user, onSaved } = await renderReview(CLEAN);
        await chooseKind(user);
        createRecipe.mockRejectedValueOnce(LOST).mockRejectedValueOnce(new APIError('Recipe already exists.', 409));
        getRecipes.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValue([SAVED]);
        await user.click(saveButton());
        await screen.findByRole('alert');
        await user.click(saveButton());
        await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Flatbread'));
    });

    it('does not create an ingredient again when only its answer was lost', async () => {
        const { user, onSaved } = await renderReview(recipeDraft({ title: 'Flatbread', recipeIngredients: [ZAATAR] }));
        await chooseKind(user);
        await user.click(screen.getByRole('button', { name: 'Create new ingredient' }));
        await user.click(screen.getByRole('button', { name: 'Use new ingredient' }));
        createIngredient.mockRejectedValue(LOST);
        await user.click(saveButton());
        await screen.findByRole('alert');
        getIngredients.mockResolvedValue([...CATALOG, { id: 90, name: "za'atar", qualifiers: ['Sadaf'] }]);
        await user.click(saveButton());
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(createIngredient).toHaveBeenCalledTimes(1);
        expect(createRecipe.mock.calls[0][0]).toMatchObject({ recipeIngredients: [{ ingredient_id: 90 }] });
    });
});

describe('words a step repeats', () => {
    it('offers no link and says why', async () => {
        const warning = {
            code: 'REF_UNIT_MISMATCH' as const, path: 'instructions[0]',
            message: "No line accepts the unit of '2 tbsp salt'; it names recipeIngredients[0] '5 tsp salt'. Kept as text.",
        };
        await renderReview(recipeDraft({
            recipeIngredients: [SALT],
            instructions: [draftStep(['Add 2 tbsp salt, then 2 tbsp salt.']), draftStep(['Add 2 tbsp salt.'])],
            warnings: [warning, warning, { ...warning, path: 'instructions[1]' }],
        }));
        expect(screen.getAllByText(/The step says this more than once/)).toHaveLength(2);
        expect(screen.getAllByRole('button', { name: /^Link/ })).toHaveLength(1);
        expect(screen.getByRole('button', { name: 'Link “2 tbsp salt” to salt' })).toBeInTheDocument();
    });
});

describe('closing', () => {
    it('closes at once when nothing was entered', async () => {
        const user = userEvent.setup();
        const onClose = vi.fn();
        render(<ImportRecipe recipeKinds={KINDS} onClose={onClose} onSaved={vi.fn()} />);
        await user.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalled();
    });

    it('asks first with a review open, and Escape only closes the question', async () => {
        const { user, onClose } = await renderReview(CLEAN);
        await user.keyboard('{Escape}');
        expect(screen.getByRole('alertdialog', { name: 'Discard this import?' })).toBeInTheDocument();
        await user.keyboard('{Escape}');
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', { name: 'Close' }));
        await user.click(screen.getByRole('button', { name: 'Discard' }));
        expect(onClose).toHaveBeenCalled();
    });

    it('goes back to the text it read', async () => {
        const { user } = await renderReview(CLEAN);
        await user.click(screen.getByRole('button', { name: 'Back to the text' }));
        await user.click(screen.getByRole('button', { name: 'Go back' }));
        expect(screen.getByRole('textbox')).toHaveValue('recipe text');
    });
});
