import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import EditRecipeModal from '@/components/MealPlanner/EditRecipeModal/_EditRecipeModal';
import type { Ingredient, Recipe, RecipeIngredient, RecipeInstruction } from '@/types/MealPlanTypes';

vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipe: vi.fn(), updateRecipe: vi.fn() } }));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn() } }));
const getRecipe = vi.mocked(recipesAPI.getRecipe);
const updateRecipe = vi.mocked(recipesAPI.updateRecipe);

const CATALOG: Ingredient[] = ['flour', 'salt', 'butter'].map((name, index) => ({ id: index + 1, name }));
const line = (id: number, ingredientId: number, qty: number, unit: string) => ({
    id, order: id, ingredient_id: ingredientId, qty, unit, modifiers: null, ingredient: CATALOG[ingredientId - 1]
}) as unknown as RecipeIngredient;
const MIX: RecipeInstruction = { order: 1, content: [{ t: 'text', v: 'Mix ' }, { t: 'ref', ri_id: 11, qty: null, unit: null }, { t: 'text', v: ' in, tehn rest.' }] };
const BREAD: Recipe = {
    id: 5, title: 'Bread', recipe_kind_id: 1, abbreviation: null, lastAssigned: '2026-09-01',
    recipeIngredients: [line(11, 1, 200, 'g'), line(12, 2, 1, 'tsp')],
    instructions: [{ order: 0, content: [{ t: 'text', v: 'Preheat.' }] }, MIX],
};
const whole = (ingredient_index: number) => ({ t: 'ref', ingredient_index, qty: null, unit: null });
const text = (v: string) => ({ t: 'text', v });

const props = { onClose: vi.fn(), fetchRecipes: vi.fn(), onRecipeSaved: vi.fn() };
const section = () => within(screen.getByRole('region', { name: 'Instructions' }));
const rows = () => within(section().getByRole('list', { name: 'Instructions' })).queryAllByRole('listitem');
const openStep = (number: number) => userEvent.click(within(rows()[number - 1]).getByRole('button', { name: new RegExp(`^Step ${number}`) }));
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const field = (number: number) => screen.getByLabelText<HTMLTextAreaElement>(`Text of step ${number}`);
const sent = (call = 0) => updateRecipe.mock.calls[call][1].instructions?.map(({ content }) => content);
const open = async () => {
    render(<EditRecipeModal recipe={BREAD} recipeKinds={[{ id: 1, name: 'Baking', color: '#3366ff' }]} {...props} />);
    await screen.findByRole('button', { name: 'Add step' });
};

beforeEach(() => {
    vi.clearAllMocks();
    getRecipe.mockReset().mockResolvedValue(BREAD);
    // Other steps than were shown, as an answer to a save of steps has.
    updateRecipe.mockReset().mockResolvedValue({ ...BREAD, instructions: [] });
    vi.mocked(ingredientsAPI.getIngredients).mockReset().mockResolvedValue(CATALOG);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

it('fixes a typo in the step as it reads, and keeps its mention', async () => {
    await open();
    expect(rows().map(row => row.textContent)).toEqual(['Step 1Preheat.', 'Step 2Mix 200 g flour in, tehn rest.']);
    await openStep(2);
    expect(field(2)).toHaveValue('Mix 200 g flour in, tehn rest.');
    await userEvent.type(field(2), '{Backspace>3/}hen', { initialSelectionStart: 24, initialSelectionEnd: 24 });
    expect(field(2)).toHaveValue('Mix 200 g flour in, then rest.');
    await press('Save');
    expect(sent()).toEqual([[text('Preheat.')], [text('Mix '), whole(0), text(' in, then rest.')]]);
    expect(updateRecipe.mock.calls[0][1].recipeIngredients?.map(({ id }) => id)).toEqual([11, 12]);
    expect(updateRecipe.mock.calls[0][1].instructionsBase).toEqual(BREAD.instructions?.map(({ content }) => ({ content })));
    expect(props.onClose).toHaveBeenCalled();
});

it('adds a step that mentions a new ingredient, with an amount of its own', async () => {
    await open();
    await press('Add ingredient');
    await userEvent.click(screen.getByLabelText('Pick an ingredient'));
    await userEvent.click(await screen.findByRole('option', { name: 'butter' }));
    await userEvent.type(screen.getByLabelText('Amount'), '50');
    await userEvent.selectOptions(screen.getByLabelText('Unit'), 'g');
    await press('Done');

    await press('Add step');
    expect(field(3)).toHaveFocus();
    await userEvent.type(field(3), 'Melt');
    await press('Mention an ingredient');
    await userEvent.click(within(screen.getByRole('group', { name: 'Ingredient to mention' })).getByRole('button', { name: '50 g butter' }));
    expect(field(3)).toHaveFocus();
    await userEvent.type(field(3), ' slowly', { initialSelectionStart: field(3).selectionStart });
    expect(field(3)).toHaveValue('Melt 50 g butter slowly');
    await press('Amounts');
    const amounts = within(screen.getByRole('group', { name: 'Amount of butter in step 3' }));
    // It starts in the line's unit; Enter closes the step and saves nothing.
    await userEvent.type(amounts.getByLabelText('Amount'), '20{Enter}');
    expect(updateRecipe).not.toHaveBeenCalled();
    expect(rows()[2]).toHaveTextContent('Melt 20 g butter slowlyNot saved yet');
    await press('Save');
    expect(sent()?.[2]).toEqual([text('Melt '), { t: 'ref', ingredient_index: 2, qty: 20, unit: 'g' }, text(' slowly')]);
});

it('keeps the unit of a mention whose amount is typed anew; empty is the whole line', async () => {
    const butter: Recipe = { ...BREAD, recipeIngredients: [line(11, 3, 1, 'cup')],
        instructions: [{ order: 0, content: [{ t: 'text', v: 'Melt ' }, { t: 'ref', ri_id: 11, qty: 2, unit: 'tbsp' }] }] };
    getRecipe.mockResolvedValue(butter);
    await open();
    await openStep(1);
    await press('Amounts');
    await userEvent.type(screen.getByLabelText('Amount'), '{Backspace}3');
    expect(field(1)).toHaveValue('Melt 3 tbsp butter');
    await userEvent.type(screen.getByLabelText('Amount'), '{Backspace}');
    expect(field(1)).toHaveValue('Melt 1 cup butter');
    await userEvent.type(screen.getByLabelText('Amount'), '4');
    await press('Save');
    expect(sent()).toEqual([[text('Melt '), { t: 'ref', ingredient_index: 0, qty: 4, unit: 'tbsp' }]]);
});

it('says that an older server did not save the steps, and keeps them', async () => {
    await open();
    await openStep(1);
    await userEvent.type(field(1), ' Wait.');
    await userEvent.type(screen.getByLabelText('Recipe Title'), '!');
    updateRecipe.mockResolvedValueOnce({ ...BREAD, title: 'Bread!' });
    await press('Save');
    expect(await screen.findByText(/^The steps were not saved: the server still runs an older version/)).toBeVisible();
    expect(props.onClose).not.toHaveBeenCalled();
    expect(field(1)).toHaveValue('Preheat. Wait.');
    updateRecipe.mockResolvedValueOnce({ ...BREAD, instructions: [{ order: 0, content: [{ t: 'text', v: 'Preheat. Wait.' }] }, MIX] });
    await press('Save');
    expect(updateRecipe.mock.calls[1][1]).not.toHaveProperty('title');
    expect(sent(1)?.[0]).toEqual([text('Preheat. Wait.')]);
    expect(props.onClose).toHaveBeenCalled();
});

it('puts a mention in place of selected words, and says when changed words stop following the list', async () => {
    await open();
    await openStep(2);
    const warning = 'No longer linked to the ingredient list: “200 g flour”. Mention it again if the step still uses it.';
    await userEvent.type(field(2), 'xy', { initialSelectionStart: 12, initialSelectionEnd: 12 });
    await userEvent.type(field(2), ' Eat.');
    expect(section().getByText(warning)).toBeVisible();
    await press('Done');
    expect(within(rows()[1]).getByText(warning)).toBeVisible();
    await openStep(2);
    await userEvent.type(field(2), '{Backspace>5/}');
    // Taken back letter by letter, it is a mention again; another amount is one too.
    await userEvent.type(field(2), '{Backspace>2/}', { initialSelectionStart: 14, initialSelectionEnd: 14 });
    expect(section().queryByText(warning)).not.toBeInTheDocument();
    await userEvent.type(field(2), '{Backspace>2/}50', { initialSelectionStart: 7, initialSelectionEnd: 7 });
    expect(field(2)).toHaveValue('Mix 250 g flour in, tehn rest.');
    expect(section().queryByText(/^No longer linked/)).not.toBeInTheDocument();
    await userEvent.type(field(2), 'x', { initialSelectionStart: 12, initialSelectionEnd: 12 });
    // As it was before the amount was typed.
    expect(section().getByText(warning)).toBeVisible();
    act(() => { field(2).focus(); field(2).setSelectionRange(4, 16); });
    await press('Mention an ingredient');
    await userEvent.click(within(screen.getByRole('group', { name: 'Ingredient to mention' })).getByRole('button', { name: '200 g flour' }));
    expect(field(2)).toHaveValue('Mix 200 g flour in, tehn rest.');
    await press('Cancel');
    // Back to what is stored: nothing to discard.
    expect(props.onClose).toHaveBeenCalled();
});

it('splits a step at the cursor, and says what to do without one', async () => {
    await open();
    await openStep(2);
    await press('Split step 2 at the cursor');
    expect(section().getByText(/^Put the cursor in the text/)).toBeVisible();
    act(() => { field(2).focus(); field(2).setSelectionRange(20, 20); });
    await press('Split step 2 at the cursor');
    expect(rows().map(row => row.querySelector('textarea')?.value ?? row.textContent)).toEqual(
        ['Step 1Preheat.', 'Mix 200 g flour in,', 'Step 3tehn rest.Not saved yet']);
    expect(section().getByText('The rest is now step 3 of 3.')).toBeInTheDocument();
});

it('moves and removes steps, keeping the focus', async () => {
    await open();
    await press('Move step 2 up');
    expect(section().getByText('Step 2 is now step 1 of 2.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move step 1 up' })).toHaveFocus();
    await openStep(2);
    await press('Remove step 2');
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Remove step?Step 2 will be taken out of the recipe when you save.');
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Step 1/ })).toHaveFocus());
    await press('Save');
    expect(sent()).toEqual([[text('Mix '), whole(0), text(' in, tehn rest.')]]);
});

it('opens a step without words instead of saving, and lets a blank new one go without a question', async () => {
    await open();
    await press('Add step');
    await press('Save');
    expect(updateRecipe).not.toHaveBeenCalled();
    expect(screen.getByText('Check step 3: This step is empty. Write it or remove it.')).toBeVisible();
    await press('Remove step 3');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await press('Cancel');
    expect(props.onClose).toHaveBeenCalled();
});

it('can be closed after a step changed while a new ingredient line is still blank', async () => {
    await open();
    await press('Add ingredient');
    await openStep(1);
    await userEvent.type(field(1), ' Wait.');
    await press('Cancel');
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Discard your changes?');
});

it('shows steps changed on another device beside one’s own, to take or to replace', async () => {
    const theirs: Recipe = { ...BREAD, instructions: [{ order: 0, content: [{ t: 'text', v: 'Preheat to 220.' }] }, MIX] };
    await open();
    await openStep(1);
    await userEvent.type(field(1), ' Wait.');
    updateRecipe.mockRejectedValueOnce(new APIError('Nothing was saved: the steps were changed since you opened this recipe.', 409));
    getRecipe.mockResolvedValue(theirs);
    await press('Save');
    const stored = await screen.findByRole('group', { name: 'Stored steps' });
    expect(within(stored).getAllByRole('listitem').map(item => item.textContent)).toEqual(['Preheat to 220.', 'Mix 200 g flour in, tehn rest.']);
    expect(screen.getByText('Nothing was saved: the steps were changed since you opened this recipe. Check the changes, then save again.')).toBeVisible();
    expect(field(1)).toHaveValue('Preheat. Wait.');
    await press('Use the stored steps');
    expect(screen.queryByRole('group', { name: 'Stored steps' })).not.toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent('Step 1Preheat to 220.');
    await press('Cancel');
    expect(props.onRecipeSaved).toHaveBeenCalledWith(theirs);
});
