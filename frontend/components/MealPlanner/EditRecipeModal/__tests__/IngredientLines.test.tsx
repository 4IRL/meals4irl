import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import EditRecipeModal from '@/components/MealPlanner/EditRecipeModal/_EditRecipeModal';
import type { Ingredient, Recipe, RecipeIngredient } from '@/types/MealPlanTypes';

vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipe: vi.fn(), updateRecipe: vi.fn() } }));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn(), createIngredient: vi.fn() } }));
const getRecipe = vi.mocked(recipesAPI.getRecipe);
const SAVE_ID = expect.stringMatching(/^[0-9a-f]{32}$/);
const updateRecipe = vi.mocked(recipesAPI.updateRecipe);

const CATALOG: Ingredient[] = ['flour', 'salt', 'oil', 'butter'].map((name, index) => ({ id: index + 1, name }));
// Values as the API sends them: null for what is missing.
const line = (id: number, ingredientId: number, qty: number | null, unit: string | null) => ({
    id, order: id, ingredient_id: ingredientId, qty, unit, modifiers: null, ingredient: CATALOG[ingredientId - 1]
}) as unknown as RecipeIngredient;
const LISTED: Recipe = { id: 5, title: 'Bread', recipe_kind_id: 1, abbreviation: null, lastAssigned: '2026-09-01' };
const BREAD: Recipe = {
    ...LISTED,
    recipeIngredients: [line(11, 1, 2, 'cup'), line(12, 2, 1, 'x'), line(13, 3, 3, 'tbsp')],
    instructions: [
        { order: 0, content: [{ t: 'text', v: 'Preheat.' }] },
        { order: 1, content: [{ t: 'text', v: 'Mix ' }, { t: 'ref', ri_id: 11, qty: 1, unit: 'cup' }, { t: 'text', v: ' in.' }] },
    ],
};

const props = { onClose: vi.fn(), fetchRecipes: vi.fn(), onRecipeSaved: vi.fn() };
const rows = () => within(screen.getByRole('list', { name: 'Ingredients' })).getAllByRole('listitem');
const rowTexts = () => rows().map(row => row.querySelector('button')?.textContent);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const save = () => press('Save');
const type = async (label: string | RegExp, text: string) => {
    await userEvent.clear(screen.getByLabelText(label));
    if (text) await userEvent.type(screen.getByLabelText(label), text);
};
const sentLines = (call = 0) => updateRecipe.mock.calls[call][1].recipeIngredients;

const open = async (recipe: Recipe = LISTED) => {
    render(<EditRecipeModal recipe={recipe} recipeKinds={[{ id: 1, name: 'Baking', color: '#3366ff' }]} {...props} />);
    await screen.findByRole('button', { name: 'Add ingredient' });
};
const addButter = async () => {
    await press('Add ingredient');
    await userEvent.click(screen.getByLabelText('Pick an ingredient'));
    await userEvent.click(await screen.findByRole('option', { name: 'butter' }));
};

beforeEach(() => {
    vi.clearAllMocks();
    getRecipe.mockReset().mockResolvedValue(BREAD);
    updateRecipe.mockReset().mockResolvedValue({ ...BREAD, title: 'Saved' });
    vi.mocked(ingredientsAPI.getIngredients).mockReset().mockResolvedValue(CATALOG);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('editing lines', () => {
    it('loads the lines itself and sends none when only the title changed', async () => {
        await open();
        expect(rowTexts()).toEqual(['2 cups flour', '1x salt', '3 tbsp oil']);
        await type('Recipe Title', 'Loaf');
        await save();
        expect(updateRecipe).toHaveBeenCalledWith(5, { title: 'Loaf', saveId: SAVE_ID });
    });

    it('sends the changed line and the lines as shown, without the title', async () => {
        await open();
        await press('1x salt');
        await type('Amount', '1 1/2');
        await userEvent.selectOptions(screen.getByLabelText('Unit'), 'tsp');
        await type(/Prep note/, 'fine{Enter}');
        expect(screen.queryByLabelText('Amount')).not.toBeInTheDocument();
        expect(updateRecipe).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: /^1 1\/2 tsp salt/ })).toHaveFocus();

        await save();
        expect(updateRecipe).toHaveBeenCalledTimes(1);
        expect(Object.keys(updateRecipe.mock.calls[0][1]).sort()).toEqual(['recipeIngredients', 'recipeIngredientsBase', 'saveId']);
        expect(sentLines()?.[1]).toEqual({ id: 12, ingredient_id: 2, qty: 1.5, unit: 'tsp', modifiers: 'fine' });
        expect(props.onRecipeSaved).toHaveBeenCalledWith(expect.objectContaining({ title: 'Saved' }));
        expect(props.onClose).toHaveBeenCalled();
    });

    it('changes the ingredient of a line in place', async () => {
        await open();
        await press('2 cups flour');
        await press('Change the ingredient flour');
        await userEvent.click(screen.getByLabelText('Pick an ingredient'));
        await userEvent.click(await screen.findByRole('option', { name: 'butter' }));
        expect(screen.getByLabelText('Amount')).toHaveFocus();
        await save();
        expect(sentLines()?.[0]).toEqual({ id: 11, ingredient_id: 4, qty: 2, unit: 'cup', modifiers: null });
    });

    it('adds a line, and plans a new ingredient named as typed without creating it', async () => {
        await open();
        await press('Add ingredient');
        expect(screen.getByLabelText('Pick an ingredient')).toHaveFocus();
        await userEvent.type(screen.getByLabelText('Pick an ingredient'), 'egg');
        await press('Create new ingredient');
        expect(screen.getByLabelText('New ingredient name')).toHaveValue('egg');
        await userEvent.keyboard('{Enter}');
        expect(updateRecipe).not.toHaveBeenCalled();
        await press('Use new ingredient');
        await userEvent.type(screen.getByLabelText('Amount'), '2');
        await userEvent.selectOptions(screen.getByLabelText('Unit'), 'ea');
        await save();
        expect(sentLines()?.[3]).toEqual({ newIngredient: { name: 'egg', qualifiers: [] }, qty: 2, unit: 'ea', modifiers: null });
        expect(ingredientsAPI.createIngredient).not.toHaveBeenCalled();
    });

    it('creates an unknown ingredient straight from the search list', async () => {
        await open();
        await press('Add ingredient');
        await userEvent.type(screen.getByLabelText('Pick an ingredient'), 'egg');
        await press(/^No such ingredient/);
        expect(screen.getByLabelText('New ingredient name')).toHaveValue('egg');
        expect(screen.getByLabelText('New ingredient name')).toHaveFocus();
        expect(screen.queryByRole('button', { name: /^No such/ })).not.toBeInTheDocument();

        // Searching for another one leads back to the form, with that name.
        await userEvent.type(screen.getByLabelText('New ingredient name'), 's');
        await userEvent.type(screen.getByLabelText('Pick an ingredient'), 'xyz');
        await press(/^No such ingredient/);
        expect(screen.getByLabelText('New ingredient name')).toHaveFocus();
        expect(screen.getByLabelText('New ingredient name')).toHaveValue('xyz');
    });

    it('moves a line by button, keeping focus and saying where it is', async () => {
        await open();
        const down = () => screen.getByRole('button', { name: 'Move 2 cups flour down' });
        await userEvent.click(down());
        expect(down()).toHaveFocus();
        await userEvent.keyboard('{Enter}');
        expect(rowTexts()).toEqual(['1x salt', '3 tbsp oil', '2 cups flour']);
        expect(within(screen.getByRole('region', { name: 'Ingredients' })).getByRole('status')).toHaveTextContent('2 cups flour is now 3 of 3.');
        expect(down()).toHaveFocus();
        expect(down()).toHaveAttribute('aria-disabled', 'true');
        await userEvent.keyboard('{Enter}');
        expect(rowTexts()[2]).toBe('2 cups flour');
        await save();
        expect(sentLines()?.map(sent => sent.id)).toEqual([12, 13, 11]);
    });

    it('tells the move buttons of two lines of one ingredient apart', async () => {
        getRecipe.mockResolvedValue({ ...BREAD, recipeIngredients: [line(11, 1, 2, 'cup'), line(12, 1, 5, 'g')] });
        await open();
        expect(screen.getAllByRole('button', { name: /^Move (?!step)/ }).map(button => button.getAttribute('aria-label')))
            .toEqual(['Move 2 cups flour up', 'Move 2 cups flour down', 'Move 5 g flour up', 'Move 5 g flour down']);
    });

    it('removes a line after asking', async () => {
        await open();
        await press('1x salt');
        await press('Remove salt');
        await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }));
        expect(rowTexts()).toEqual(['2 cups flour', '3 tbsp oil']);
        await waitFor(() => expect(screen.getByRole('button', { name: '3 tbsp oil' })).toHaveFocus());
        await save();
        expect(sentLines()?.map(sent => sent.id)).toEqual([11, 13]);
        expect(updateRecipe.mock.calls[0][1].recipeIngredientsBase).toHaveLength(3);
    });

    it('removes a line a step uses once the user agrees; the step keeps its words', async () => {
        await open();
        await press('2 cups flour');
        expect(screen.getByText(/step 2 keeps its own 1 cup/)).toBeInTheDocument();
        await press('Remove flour');
        expect(screen.getByRole('alertdialog')).toHaveTextContent('Step 2 will still name it, as plain words.');
        await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }));
        await save();
        expect(sentLines()?.map(sent => sent.id)).toEqual([12, 13]);
        expect(updateRecipe.mock.calls[0][1].instructions?.[1]).toEqual({ content: [{ t: 'text', v: 'Mix 1 cup flour in.' }] });
        expect(updateRecipe.mock.calls[0][1].instructionsBase).toEqual(BREAD.instructions?.map(({ content }) => ({ content })));
    });

    it('opens the line that is wrong instead of saving', async () => {
        await open();
        await press('1x salt');
        await type('Amount', '0');
        await press('Done');
        await save();
        expect(updateRecipe).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Amount')).toBeInvalid();
        expect(screen.getByText(/^Check salt:/)).toBeInTheDocument();
        await waitFor(() => expect(screen.getByRole('button', { name: /^0x salt/ })).toHaveFocus());
    });
});

describe('closing', () => {
    it('asks before dropping changes, also on Escape, and Escape only closes the question', async () => {
        await open();
        await press('Move 1x salt up');
        await userEvent.keyboard('{Escape}');
        expect(screen.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeInTheDocument();
        await userEvent.keyboard('{Escape}');
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(rowTexts()[0]).toBe('1x salt');
        await waitFor(() => expect(screen.getByRole('button', { name: 'Move 1x salt up' })).toHaveFocus());
        expect(props.onClose).not.toHaveBeenCalled();

        await press('Cancel');
        await press('Discard');
        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(updateRecipe).not.toHaveBeenCalled();
    });

    it('does not ask for a blank new line or a change taken back', async () => {
        await open();
        await press('Add ingredient');
        await press('Move 1x salt up');
        await press('Move 1x salt down');
        await press('Cancel');
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });
});

describe('when loading fails', () => {
    it('offers Retry, and a title saved meanwhile sends no lines', async () => {
        getRecipe.mockRejectedValueOnce(new Error('offline'));
        render(<EditRecipeModal recipe={LISTED} recipeKinds={[]} {...props} />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the ingredients.');
        await type('Recipe Title', 'Loaf');
        updateRecipe.mockRejectedValueOnce(new APIError('No.', 409));
        await save();
        expect(updateRecipe).toHaveBeenCalledWith(5, { title: 'Loaf', saveId: SAVE_ID });
        await press('Retry');
        expect(await screen.findByRole('button', { name: '1x salt' })).toBeInTheDocument();
    });
});

describe('a save that does not go through', () => {
    const editSalt = async () => {
        await press('1x salt');
        await type('Amount', '4');
    };
    const SAVED = { ...BREAD, recipeIngredients: [line(11, 1, 2, 'cup'), line(12, 2, 4, 'x'), line(13, 3, 3, 'tbsp')] };

    it('sends one request for two taps', async () => {
        updateRecipe.mockReturnValue(new Promise(() => {}));
        await open();
        await editSalt();
        const form = screen.getByRole('button', { name: 'Save' }).closest('form');
        await act(async () => { fireEvent.submit(form!); fireEvent.submit(form!); });
        expect(updateRecipe).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Amount')).toBeDisabled();
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it('a refusal keeps the edits and shows what another device changed', async () => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValueOnce(new APIError('Nothing was saved: salt was changed since you opened this recipe.', 409));
        getRecipe.mockResolvedValue({ ...BREAD, recipeIngredients: [line(12, 2, 9, 'x'), line(11, 1, 5, 'cup')] });
        await save();
        expect(await screen.findByText(/Nothing was saved/)).toBeInTheDocument();
        expect(rowTexts()).toEqual([expect.stringMatching(/^4x salt/), '5 cups flour']);
        expect(screen.getByText(/Stored now: “9x salt”/)).toBeInTheDocument();
        await save();
        expect(sentLines(1)?.[0]).toMatchObject({ id: 12, qty: 4 });
        expect(updateRecipe.mock.calls[1][1].recipeIngredientsBase?.[0]).toMatchObject({ id: 12, qty: 9 });
        expect(props.onClose).toHaveBeenCalled();
    });

    it.each([
        ['field errors', new APIError('[{"type":"missing","loc":["body"]}]', 422)],
        ['no text', new APIError('HTTP error! status: 400', 400)],
    ])('says an unexpected refusal in plain words: %s', async (_what, error) => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValueOnce(error);
        await save();
        expect(await screen.findByText('The recipe could not be saved. Nothing was changed.')).toBeInTheDocument();
        expect(screen.getByLabelText('Amount')).toHaveValue('4');
    });

    it('a server error on a title says no code', async () => {
        await open();
        await type('Recipe Title', 'Loaf');
        updateRecipe.mockRejectedValueOnce(new APIError('HTTP error! status: 500', 500));
        await save();
        expect(await screen.findByText(/^Your changes are not all saved/)).toBeInTheDocument();
    });

    it('a lost answer to a title alone is looked up and confirmed: saved after all', async () => {
        await open();
        await type('Recipe Title', 'Loaf');
        const saved = { ...BREAD, title: 'Loaf' };
        updateRecipe.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(saved);
        getRecipe.mockResolvedValue(saved);
        await save();
        await waitFor(() => expect(props.onClose).toHaveBeenCalled());
        expect(props.onRecipeSaved).toHaveBeenCalledWith(saved);
    });

    it.each([['loaded', false], ['not loaded', true]])('a lost title answer that cannot be looked up, lines %s', async (_what, noLines) => {
        if (noLines) getRecipe.mockRejectedValue(new Error('network'));
        render(<EditRecipeModal recipe={LISTED} recipeKinds={[]} {...props} />);
        await screen.findByRole('button', { name: noLines ? 'Retry' : 'Add ingredient' });
        await type('Recipe Title', 'Loaf');
        updateRecipe.mockRejectedValueOnce(new Error('network'));
        getRecipe.mockRejectedValue(new Error('network'));
        await save();
        expect(await screen.findByText(/may be stored or not. Press Save to check/)).toBeInTheDocument();
        await press('Cancel');
        expect(screen.getByRole('alertdialog')).toHaveTextContent('it may be stored or not');
        await press('Keep editing');

        getRecipe.mockResolvedValue({ ...BREAD, title: 'Loaf' });
        await save();
        await waitFor(() => expect(props.onClose).toHaveBeenCalled());
        // Nothing left to change; it only makes sure that the lost one cannot arrive any more.
        expect(updateRecipe.mock.calls[1][1]).toEqual({
            asRead: expect.objectContaining({ title: 'Loaf' }), saveId: SAVE_ID, withdraws: [updateRecipe.mock.calls[0][1].saveId]
        });
    });

    it('a duplicate title leaves the lines alone', async () => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValueOnce(new APIError('Recipe already exists.', 409));
        await save();
        expect(await screen.findByText('Recipe already exists.')).toBeInTheDocument();
        expect(getRecipe).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Amount')).toHaveValue('4');
    });

    it('a lost answer is looked up, and closing waits for the server to confirm it', async () => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(SAVED);
        getRecipe.mockResolvedValue(SAVED);
        await save();
        await waitFor(() => expect(props.onClose).toHaveBeenCalled());
        expect(props.onRecipeSaved).toHaveBeenCalledWith(SAVED);
        expect(updateRecipe).toHaveBeenCalledTimes(2);
        expect(updateRecipe.mock.calls[1][1]).not.toHaveProperty('recipeIngredients');
    });

    it('a lost answer is looked up: not saved', async () => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValueOnce(new APIError('Bad gateway', 502));
        await save();
        expect(await screen.findByText(/^Your changes are not all saved/)).toBeInTheDocument();
        expect(screen.getByLabelText('Amount')).toHaveValue('4');
    });

    it('does not call a lost save done when a line may be missing', async () => {
        await open();
        await addButter();
        // The save never arrived, and another device made the same line out of the oil.
        updateRecipe.mockRejectedValueOnce(new Error('network'));
        getRecipe.mockResolvedValue({ ...BREAD, recipeIngredients: [...BREAD.recipeIngredients!.slice(0, 2), line(13, 4, null, null)] });
        await save();
        expect(await screen.findByText(/^Check the changes/)).toBeInTheDocument();
        expect(screen.getByText(/may be one of the other lines already/)).toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();

        // Leaving now shows the stored lines in the open recipe, not the old ones.
        await press('Cancel');
        await press('Discard');
        expect(props.onClose).toHaveBeenCalled();
        expect(props.onRecipeSaved).toHaveBeenCalledWith(await getRecipe.mock.results.at(-1)?.value);
    });

    it('while it stays unknown, Save checks first and adds nothing twice', async () => {
        await open();
        await addButter();
        updateRecipe.mockRejectedValueOnce(new Error('network'));
        getRecipe.mockRejectedValue(new Error('network'));
        await save();
        expect(await screen.findByText(/may be stored or not/)).toBeInTheDocument();
        await save();
        expect(updateRecipe).toHaveBeenCalledTimes(1);

        // Back online: the first save did work, and the new line was edited since. It is replaced, not
        // doubled, once the user has seen what is stored.
        getRecipe.mockResolvedValue({ ...BREAD, recipeIngredients: [...BREAD.recipeIngredients!, line(14, 4, null, null)] });
        await type('Amount', '3');
        await userEvent.selectOptions(screen.getByLabelText('Unit'), 'g');
        await save();
        expect(updateRecipe).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/Stored now: “butter”/)).toBeInTheDocument();
        await save();
        expect(updateRecipe).toHaveBeenCalledTimes(2);
        expect(sentLines(1)).toHaveLength(4);
        expect(sentLines(1)?.[3]).toMatchObject({ id: 14, qty: 3, unit: 'g' });
    });

    it('says it when a changed title is stored as neither shown nor sent, and then replaces it', async () => {
        await open();
        await type('Recipe Title', 'Loaf');
        updateRecipe.mockRejectedValueOnce(new Error('network'));
        getRecipe.mockResolvedValue({ ...BREAD, title: 'Toast', recipe_kind_id: 2 });
        await save();
        expect(await screen.findByText(/^The title was changed since you opened this recipe, to “Toast”\. Check/)).toBeInTheDocument();
        await save();
        // The lost save was not found, so it may still arrive: this one holds only for what was read.
        expect(updateRecipe.mock.calls[1][1]).toEqual({
            title: 'Loaf',
            asRead: { title: 'Toast', abbreviation: null, recipe_kind_id: 2, recipeIngredients: expect.any(Array), instructions: expect.any(Array) },
            saveId: SAVE_ID,
            withdraws: [updateRecipe.mock.calls[0][1].saveId]
        });
    });

    it('withdraws every lost save, and says what is open when that is lost too', async () => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValue(new Error('network'));
        await save();
        await screen.findByText(/^Your changes are not all saved/);
        getRecipe.mockResolvedValue(SAVED);
        await save();
        // The second save and the one that should confirm it, both lost.
        expect(await screen.findByText(/^What you see is stored, but an earlier save got no answer/)).toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();
        updateRecipe.mockResolvedValue(SAVED);
        await save();
        const bodies = updateRecipe.mock.calls.map(([, body]) => body);
        expect(bodies).toHaveLength(4);
        expect(bodies[3]).toEqual({ asRead: expect.anything(), saveId: SAVE_ID, withdraws: bodies.slice(0, 3).map(({ saveId }) => saveId) });
        expect(new Set(bodies.map(({ saveId }) => saveId)).size).toBe(4);
        expect(props.onClose).toHaveBeenCalled();
    });

    it('names a title someone else set back to what an older lost save had sent', async () => {
        await open();
        updateRecipe.mockRejectedValue(new Error('network'));
        for (const title of ['Loaf', 'Toast']) {
            getRecipe.mockResolvedValue({ ...BREAD, title });
            await type('Recipe Title', title);
            await save();
            await screen.findByText(/^What you see is stored/);
        }
        getRecipe.mockResolvedValue({ ...BREAD, title: 'Loaf' });
        updateRecipe.mockRejectedValueOnce(new APIError('Nothing was saved: this recipe was changed since it was last read.', 409));
        await save();
        expect(await screen.findByText(/The title was changed since you opened this recipe, to “Loaf”/)).toBeInTheDocument();
    });

    it('a lost save that arrives after the check is not overlooked', async () => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValueOnce(new Error('network'));
        await save();
        expect(await screen.findByText(/^Your changes are not all saved/)).toBeInTheDocument();
        // Put back, so nothing differs from what was read; and only now the lost save arrives.
        await type('Amount', '1');
        updateRecipe.mockRejectedValueOnce(new APIError('Nothing was saved: this recipe was changed since it was last read.', 409));
        getRecipe.mockResolvedValue(SAVED);
        await save();
        expect(updateRecipe.mock.calls[1][1]).toEqual({
            asRead: expect.objectContaining({ title: 'Bread' }), saveId: SAVE_ID, withdraws: [updateRecipe.mock.calls[0][1].saveId]
        });
        expect(await screen.findByText(/^Nothing was saved: this recipe was changed/)).toBeInTheDocument();
        expect(screen.getByLabelText('Amount')).toHaveValue('1');
        await save();
        expect(sentLines(2)?.[1]).toMatchObject({ id: 12, qty: 1 });
        expect(updateRecipe.mock.calls[2][1]).not.toHaveProperty('asRead');
        expect(props.onClose).toHaveBeenCalled();
    });

    it('a change put back after a lost save is sent, and closing asks', async () => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValueOnce(new Error('network'));
        getRecipe.mockRejectedValueOnce(new Error('network'));
        await save();
        await screen.findByText(/may be stored or not/);
        await type('Amount', '1');
        await press('Cancel');
        await press('Keep editing');
        getRecipe.mockResolvedValue(SAVED);
        await save();
        expect(sentLines(1)?.[1]).toMatchObject({ id: 12, qty: 1 });
        expect(screen.queryByText(/Stored now/)).not.toBeInTheDocument();
        expect(props.onClose).toHaveBeenCalled();
    });

    it('a save pressed while the recipe is still loading waits for it', async () => {
        let answer: (recipe: Recipe) => void = () => undefined;
        getRecipe.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
        render(<EditRecipeModal recipe={LISTED} recipeKinds={[]} {...props} />);
        await type('Recipe Title', 'Loaf');
        await save();
        expect(updateRecipe).not.toHaveBeenCalled();
        await act(async () => answer(BREAD));
        expect(updateRecipe).toHaveBeenCalledWith(5, { title: 'Loaf', saveId: SAVE_ID });
    });

    it('discarding while it stays unknown shows the recipe as stored', async () => {
        await open();
        await editSalt();
        updateRecipe.mockRejectedValueOnce(new Error('network'));
        getRecipe.mockRejectedValueOnce(new Error('network'));
        await save();
        await screen.findByText(/may be stored or not/);
        getRecipe.mockResolvedValue(SAVED);
        await press('Cancel');
        expect(screen.getByRole('alertdialog')).toHaveTextContent('it may be stored or not');
        await press('Discard');
        await waitFor(() => expect(props.onRecipeSaved).toHaveBeenCalledWith(SAVED));
    });
});
