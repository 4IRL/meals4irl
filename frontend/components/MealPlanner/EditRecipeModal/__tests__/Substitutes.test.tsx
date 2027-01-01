import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import EditRecipeModal from '@/components/MealPlanner/EditRecipeModal/_EditRecipeModal';
import { FakeRecipeServer } from '@/test-utils/fakeRecipeServer';
import type { Ingredient } from '@/types/MealPlanTypes';

vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipe: vi.fn(), updateRecipe: vi.fn() } }));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn() } }));
const updateRecipe = vi.mocked(recipesAPI.updateRecipe);

const CATALOG: Ingredient[] = ['flour', 'salt', 'oil', 'butter'].map((name, index) => ({ id: index + 1, name }));
const LISTED = { id: 5, title: 'Bread', recipe_kind_id: 1, abbreviation: null, lastAssigned: '2026-09-01' };
const props = { onClose: vi.fn(), fetchRecipes: vi.fn(), onRecipeSaved: vi.fn() };
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const group = (name: string) => within(screen.getByRole('group', { name }));
const options = () => within(screen.getByRole('listbox')).getAllByRole('option').map(option => option.textContent);

let server: FakeRecipeServer;
const stored = () => server.recipe.recipeIngredients!.map(({ ingredient, substitutes }) =>
    [ingredient.name, ...substitutes!.map(({ ingredient, qty, unit }) => `${ingredient.name} ${qty} ${unit}`)]);

beforeEach(async () => {
    vi.clearAllMocks();
    server = new FakeRecipeServer(LISTED, CATALOG);
    await server.put({
        recipeIngredients: [
            { ingredient_id: 4, qty: 250, unit: 'g', modifiers: null, substitutes: [{ substitute_id: 3, qty: 200, unit: 'mL' }] },
            { ingredient_id: 2, qty: 1, unit: 'g', modifiers: null },
        ],
        recipeIngredientsBase: []
    });
    vi.mocked(recipesAPI.getRecipe).mockImplementation(() => server.read());
    updateRecipe.mockImplementation((_id, body) => server.put(body));
    vi.mocked(ingredientsAPI.getIngredients).mockResolvedValue(CATALOG);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<EditRecipeModal recipe={LISTED} recipeKinds={[{ id: 1, name: 'Baking', color: '#3366ff' }]} {...props} />);
    await screen.findByRole('button', { name: 'Add ingredient' });
});
afterEach(() => vi.restoreAllMocks());

it('are hidden until asked for', async () => {
    await press('250 g butter');
    expect(screen.queryByText('oil')).not.toBeInTheDocument();
    await press('Substitutes (1)');
    expect(group('Substitute oil').getByLabelText('Amount')).toHaveValue('200');
    await press('Substitutes (1)');
    expect(screen.queryByText('oil')).not.toBeInTheDocument();
});

it('are added from a list without the ingredient of the line or what is there already, and saved with the line', async () => {
    await press('250 g butter');
    await press('Substitutes (1)');
    await press('Add substitute');
    expect(screen.getByLabelText('Pick a substitute')).toHaveFocus();
    await userEvent.click(screen.getByLabelText('Pick a substitute'));
    expect(options()).toEqual(['flour', 'salt']);
    await userEvent.type(screen.getByLabelText('Pick a substitute'), 'butter');
    expect(screen.getByText('No other ingredient by that name.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Pick a substitute'));
    await userEvent.click(await screen.findByRole('option', { name: 'salt' }));

    const salt = group('Substitute salt');
    await vi.waitFor(() => expect(salt.getByLabelText('Amount')).toHaveFocus());
    await userEvent.keyboard('1/2');
    await userEvent.selectOptions(salt.getByLabelText('Unit'), 'tsp');
    expect(updateRecipe).not.toHaveBeenCalled();
    // Enter closes the line, as in its own amount; it does not save.
    await userEvent.type(salt.getByLabelText('Amount'), '{Enter}');
    expect(updateRecipe).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /250 g butter.*not saved yet/ })).toHaveFocus();

    await press('Save');
    expect(updateRecipe).toHaveBeenCalledTimes(1);
    expect(stored()).toEqual([['butter', 'salt 0.5 tsp', 'oil 200 mL'], ['salt']]);
    expect(props.onClose).toHaveBeenCalled();
});

it('are taken off and changed in one save', async () => {
    await press('1 g salt');
    await press('Substitutes');
    expect(screen.getByText('No substitutes yet.')).toBeInTheDocument();
    await press('Add substitute');
    await userEvent.click(screen.getByLabelText('Pick a substitute'));
    await userEvent.click(await screen.findByRole('option', { name: 'flour' }));
    await press('250 g butter');
    await press('Substitutes (1)');
    await press('Remove the substitute oil');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Add substitute' })).toHaveFocus());
    await press('Save');
    expect(stored()).toEqual([['butter'], ['salt', 'flour null null']]);
});

it('stay on screen after a refused save, and after one without an answer until it is known', async () => {
    await press('250 g butter');
    await press('Substitutes (1)');
    await press('Remove the substitute oil');
    updateRecipe.mockRejectedValueOnce(new APIError('Nothing was saved: disk full.', 422));
    await press('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was saved: disk full.');
    expect(screen.getByRole('button', { name: 'Substitutes' })).toBeInTheDocument();
    expect(stored()[0]).toEqual(['butter', 'oil 200 mL']);

    // Stored, but the answer is lost, and the recipe can be read again: it closes by itself.
    updateRecipe.mockImplementationOnce(async (_id, body) => { await server.put(body); throw new Error('network'); });
    await press('Save');
    await vi.waitFor(() => expect(props.onClose).toHaveBeenCalled());
    expect(stored()[0]).toEqual(['butter']);
});

it('names what another device stored before replacing it', async () => {
    const { id } = server.recipe.recipeIngredients![0];
    await press('250 g butter');
    await userEvent.type(screen.getByLabelText('Amount'), '0');
    const line = { id, ingredient_id: 4, qty: 250, unit: 'g', modifiers: null };
    await server.put({
        recipeIngredients: [{ ...line, substitutes: [{ substitute_id: 1, qty: 5, unit: 'g' }] }],
        recipeIngredientsBase: [{ ...line, substitutes: [{ substitute_id: 3, qty: 200, unit: 'mL' }] }]
    });
    await press('Save');
    expect(await screen.findByText(/Stored now: “250 g butter, or 5 g flour”/)).toBeInTheDocument();
    expect(stored()[0]).toEqual(['butter', 'flour 5 g']);
    await press('Save');
    expect(stored()[0]).toEqual(['butter', 'oil 200 mL']);
});

it('shows a substitute that became the ingredient of the line, and does not save it', async () => {
    await press('250 g butter');
    await press('Change the ingredient butter');
    await userEvent.click(screen.getByLabelText('Pick an ingredient'));
    await userEvent.click(await screen.findByRole('option', { name: 'oil' }));
    // Shown though nobody opened the substitutes.
    expect(group('Substitute oil').getByRole('alert')).toHaveTextContent('This is the ingredient of the line itself');
    await press('Save');
    expect(updateRecipe).not.toHaveBeenCalled();
    await press('Remove the substitute oil');
    await press('Save');
    expect(stored()[0]).toEqual(['oil']);
});

it('says that a removed line takes its substitutes with it', async () => {
    await press('250 g butter');
    await press('Remove butter');
    expect(screen.getByText('butter and its substitutes will be taken out of the recipe when you save.')).toBeInTheDocument();
});
