import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';

import { mealPlanAPI } from '@/api/mealPlanAPI';
import { recipesAPI } from '@/api/recipesAPI';
import MealPlanner from '@/components/MealPlanner/_MealPlanner';
import { usePlannerWeek } from '@/hooks/usePlannerWeek';
import { addDays, startOfWeek, toDateKey } from '@/lib/weeks';
import { createFakeMealPlans, mealRow } from '@/test-utils/fakeMealPlans';
import type { MealPlan, Recipe, RecipeKind, User } from '@/types/MealPlanTypes';

// The planner with its real selection panel, over a fake server that keeps its rows.
vi.mock('@/api/mealPlanAPI', () => ({
    mealPlanAPI: {
        getMealPlansDateBounded: vi.fn(), getSlotMealPlans: vi.fn(),
        createMealPlan: vi.fn(), updateMealPlan: vi.fn(), deleteMealPlan: vi.fn(),
    },
}));
vi.mock('@/api/dailyNoteAPI', () => ({ dailyNoteAPI: { getDailyNotes: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipes: vi.fn(), getRecipe: vi.fn() } }));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/api/groceryAPI', () => ({ groceryAPI: { generateGroceryList: vi.fn() } }));

const USERS = [{ id: 1, name: 'Sam' }, { id: 2, name: 'Alex' }] as User[];
const KINDS: RecipeKind[] = [{ id: 1, name: 'Main', color: '#336699' }];
const recipe = (id: number, title: string): Recipe =>
    ({ id, title, recipe_kind_id: 1, lastAssigned: '2025-01-01', recipeIngredients: [], instructions: [] }) as unknown as Recipe;
const RECIPES = [recipe(1, 'Soup'), recipe(2, 'Tacos'), recipe(3, 'Chili')];

const SUNDAY = startOfWeek(new Date());
const day = (offset: number) => toDateKey(addDays(SUNDAY, offset));
const label = (offset: number, meal: string) => `${dayjs(addDays(SUNDAY, offset)).format('ddd M/D')} ${meal}`;

const SUNDAY_DINNER = [mealRow(1, day(0), 'Dinner', 1, 1), mealRow(2, day(0), 'Dinner', 2, 1)];
// The leftover Lunch that dinner made, and the same dinner a week earlier.
const TUESDAY_LEFTOVER = [mealRow(3, day(2), 'Lunch', 1, 1, true), mealRow(4, day(2), 'Lunch', 2, 1, true)];
const LAST_WEEK = [mealRow(5, day(-7), 'Dinner', 1, 2), mealRow(6, day(-7), 'Dinner', 2, 2)];

let server: ReturnType<typeof createFakeMealPlans>;
const ids = () => server.fake.rows.map(row => row.id);

const Planner = () => <MealPlanner users={USERS} recipeKinds={KINDS} week={usePlannerWeek()} />;

const renderPlanner = async (rows: MealPlan[] = [...SUNDAY_DINNER, ...TUESDAY_LEFTOVER, ...LAST_WEEK]) => {
    server = createFakeMealPlans(rows);
    vi.mocked(mealPlanAPI.getMealPlansDateBounded).mockImplementation(server.api.getMealPlansDateBounded);
    vi.mocked(mealPlanAPI.getSlotMealPlans).mockImplementation(server.api.getSlotMealPlans);
    vi.mocked(mealPlanAPI.createMealPlan).mockImplementation(server.api.createMealPlan);
    vi.mocked(mealPlanAPI.updateMealPlan).mockImplementation(server.api.updateMealPlan);
    vi.mocked(mealPlanAPI.deleteMealPlan).mockImplementation(server.api.deleteMealPlan);
    render(<Planner />);
    await screen.findAllByText('Add Meal');
};
const panel = () => screen.queryByText('Select a Meal for');
const clearButton = () => screen.getByRole('button', { name: 'Clear Assigned Meal' });
const inList = (title: string) => within(document.getElementById('MealOptionList')!).getByText(title);
const openFilled = async (title: string) => {
    await userEvent.click(await screen.findByTitle(title));
    await userEvent.click(screen.getByTitle('Change meal'));
};
// Holds the next write until released.
const holdDeletes = () => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    vi.mocked(mealPlanAPI.deleteMealPlan).mockImplementation(async id => { await held; return server.api.deleteMealPlan(id); });
    return release;
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(recipesAPI.getRecipes).mockResolvedValue(RECIPES);
    vi.mocked(recipesAPI.getRecipe).mockImplementation(async id => RECIPES.find(row => row.id === id)!);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('Clear Assigned Meal', () => {
    it('shows only for a slot that holds a meal', async () => {
        await renderPlanner();
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        expect(panel()).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Clear Assigned Meal' })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Close' }));

        await openFilled('Soup');
        expect(clearButton()).toBeEnabled();
    });

    it('deletes the slot for every user, closes the panel, and leaves its leftover Lunch and last week', async () => {
        await renderPlanner();
        await openFilled('Soup');
        await userEvent.click(clearButton());

        expect(await screen.findByText(`Cleared ${label(0, 'Dinner')}: Soup`)).toBeInTheDocument();
        expect(panel()).not.toBeInTheDocument();
        expect(screen.queryByTitle('Soup')).not.toBeInTheDocument();
        expect(screen.getByTitle('Soup LO')).toBeInTheDocument();
        expect(ids()).toEqual([3, 4, 5, 6]);
    });

    it('clears a slot in the past, on the week it is shown in', async () => {
        await renderPlanner();
        await userEvent.click(screen.getByRole('button', { name: 'Previous week' }));
        await openFilled('Tacos');
        await userEvent.click(clearButton());

        await screen.findByText(`Cleared ${label(-7, 'Dinner')}: Tacos`);
        expect(ids()).toEqual([1, 2, 3, 4]);
    });

    it('sends each delete once on a double tap', async () => {
        await renderPlanner();
        await openFilled('Soup');
        const button = clearButton();
        // Both clicks land before React renders the disabled button.
        act(() => { button.click(); button.click(); });

        await screen.findByText(/^Cleared /);
        expect(server.fake.writes).toHaveLength(2);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('locks the panel and Generate while it deletes', async () => {
        await renderPlanner();
        await openFilled('Soup');
        const release = holdDeletes();
        await userEvent.click(clearButton());

        expect(clearButton()).toBeDisabled();
        expect(document.getElementById('MealOptionList')).toHaveAttribute('aria-busy', 'true');
        expect(screen.getByRole('button', { name: 'Generate grocery list' })).toBeDisabled();
        fireEvent.click(inList('Chili'));
        release();
        await screen.findByText(/^Cleared /);
        expect(server.fake.writes.map(({ method }) => method)).toEqual(['DELETE', 'DELETE']);
        expect(screen.getByRole('button', { name: 'Generate grocery list' })).toBeEnabled();
    });

    it('shows a failure in the open panel, over a slot that still holds the meal', async () => {
        await renderPlanner();
        await openFilled('Soup');
        server.fake.onWrite = () => 'refuse';
        await userEvent.click(clearButton());

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(`Couldn't clear ${label(0, 'Dinner')}. It is still Soup.`);
        expect(document.getElementById('mealSelectionPanel')).toContainElement(alert);
        expect(screen.queryByText(/^Cleared /)).not.toBeInTheDocument();

        server.fake.onWrite = () => 'ok';
        await userEvent.click(clearButton());
        await screen.findByText(/^Cleared /);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    // F33's guard, for a clear.
    it('finishes on its own week when the week changes, and closes nothing opened since', async () => {
        await renderPlanner();
        await openFilled('Soup');
        const release = holdDeletes();
        await userEvent.click(clearButton());
        await userEvent.click(screen.getByRole('button', { name: 'Next week' }));
        const cells = await screen.findAllByText('Add Meal');
        await userEvent.click(cells[2]);
        release();

        // The offer names the date, so it reads right on another week.
        await screen.findByText(`Cleared ${label(0, 'Dinner')}: Soup`);
        expect(panel()).toBeInTheDocument();
        expect(ids()).toEqual([3, 4, 5, 6]);
    });

    it('leaves the panel of another cell opened during the clear', async () => {
        await renderPlanner();
        await openFilled('Soup');
        const release = holdDeletes();
        await userEvent.click(clearButton());
        await userEvent.click(screen.getByRole('button', { name: 'Close' }));
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        release();

        await screen.findByText(/^Cleared /);
        expect(panel()).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Undo' })).not.toHaveFocus();
    });
});

describe('Clear Assigned Meal in the recipe panel', () => {
    const recipePanel = () => document.getElementById('recipePanel');
    const openRecipe = async (title: string) => userEvent.click(await screen.findByTitle(title));

    it('clears the slot, closes the recipe and puts the focus on Undo, which brings the meal back', async () => {
        await renderPlanner();
        await openRecipe('Soup');
        expect(recipePanel()).toContainElement(clearButton());
        await userEvent.click(clearButton());

        await screen.findByText(`Cleared ${label(0, 'Dinner')}: Soup`);
        expect(recipePanel()).not.toBeInTheDocument();
        expect(ids()).toEqual([3, 4, 5, 6]);
        const undo = screen.getByRole('button', { name: 'Undo' });
        await waitFor(() => expect(undo).toHaveFocus());
        await userEvent.click(undo);
        expect(await screen.findByTitle('Soup')).toBeInTheDocument();
    });

    // Closing the panels closes the recipe editor too, with whatever was typed in it.
    it('locks the editor and the picker while it deletes', async () => {
        await renderPlanner();
        await openRecipe('Soup');
        const release = holdDeletes();
        await userEvent.click(clearButton());

        expect(clearButton()).toBeDisabled();
        expect(screen.getByTitle('Edit recipe')).toBeDisabled();
        expect(screen.getByTitle('Change meal')).toBeDisabled();
        release();
        await screen.findByText(/^Cleared /);
    });

    it('shows a failure once, in the open recipe, and clears on the next tap', async () => {
        await renderPlanner();
        await openRecipe('Soup');
        server.fake.onWrite = () => 'refuse';
        await userEvent.click(clearButton());

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(`Couldn't clear ${label(0, 'Dinner')}. It is still Soup.`);
        expect(recipePanel()).toContainElement(alert);
        expect(screen.getByTitle('Edit recipe')).toBeEnabled();

        server.fake.onWrite = () => 'ok';
        await userEvent.click(clearButton());
        await screen.findByText(/^Cleared /);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('stops on a meal another device swapped, and no longer offers to clear that one', async () => {
        await renderPlanner();
        await openRecipe('Soup');
        server.fake.rows = server.fake.rows.map(row => (String(row.date) === day(0) ? { ...row, recipe_id: 2 } : row));
        await userEvent.click(clearButton());

        expect(await screen.findByRole('alert')).toHaveTextContent('It is now Tacos.');
        expect(recipePanel()).toBeInTheDocument();
        expect(server.fake.writes).toEqual([]);
        expect(screen.queryByRole('button', { name: 'Clear Assigned Meal' })).not.toBeInTheDocument();
        await userEvent.click(screen.getByTitle('Change meal'));
        expect(clearButton()).toBeEnabled();
    });
});

describe('Undo of a clear', () => {
    const clearSunday = async () => {
        await renderPlanner();
        await openFilled('Soup');
        await userEvent.click(clearButton());
        return screen.findByRole('button', { name: 'Undo' });
    };

    it('puts the same meal back for every user', async () => {
        await userEvent.click(await clearSunday());

        expect(await screen.findByTitle('Soup')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
        expect(server.fake.rows.filter(row => String(row.date) === day(0)))
            .toMatchObject([{ user_id: 1, recipe_id: 1, leftover: false }, { user_id: 2, recipe_id: 1, leftover: false }]);
    });

    it('adds the rows once on a double tap', async () => {
        const undo = await clearSunday();
        act(() => { undo.click(); undo.click(); });
        await screen.findByTitle('Soup');
        expect(server.fake.rows.filter(row => String(row.date) === day(0))).toHaveLength(2);
    });

    it('says why above the grid when it fails, and stays so it can be tried again', async () => {
        const undo = await clearSunday();
        server.fake.onWrite = () => 'refuse';
        await userEvent.click(undo);
        expect(await screen.findByRole('alert')).toHaveTextContent(`Couldn't undo. ${label(0, 'Dinner')} is still empty.`);

        server.fake.onWrite = () => 'ok';
        await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
        expect(await screen.findByTitle('Soup')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    });

    it('has the keyboard focus after a clear', async () => {
        const undo = await clearSunday();
        await waitFor(() => expect(undo).toHaveFocus());
    });

    // Fails one user's delete, then clears the rest of whatever the panel shows.
    const clearInTwoSteps = async (between: () => void = () => undefined) => {
        await renderPlanner();
        await openFilled('Soup');
        server.fake.onWrite = write => (write.id === 2 ? 'refuse' : 'ok');
        await userEvent.click(clearButton());
        await screen.findByRole('alert');
        server.fake.onWrite = () => 'ok';
        between();
        await userEvent.click(clearButton());
    };

    it('puts back everything cleared in two steps', async () => {
        await clearInTwoSteps();
        await screen.findByText(`Cleared ${label(0, 'Dinner')}: Soup`);
        await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
        await screen.findByTitle('Soup');
        expect(server.fake.rows.filter(row => String(row.date) === day(0)).map(row => row.user_id)).toEqual([1, 2]);
    });

    it('leaves the first step out once another device has changed the slot in between', async () => {
        await clearInTwoSteps(() => { server.fake.rows = server.fake.rows.map(row => (row.id === 2 ? { ...row, recipe_id: 2 } : row)); });
        // The first tap only shows the change; the next clears what is there now.
        await screen.findByText(/It is now Tacos for Alex/);
        await userEvent.click(clearButton());
        expect(await screen.findByText(`Cleared ${label(0, 'Dinner')}: Tacos for Alex`)).toBeInTheDocument();
    });

    it('is gone after 15 seconds and after the next pick', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        await clearSunday();
        act(() => { vi.advanceTimersByTime(14_000); });
        expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
        act(() => { vi.advanceTimersByTime(1_500); });
        expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();

        await openFilled('Soup LO');
        await userEvent.click(clearButton());
        await screen.findByRole('button', { name: 'Undo' });
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        await userEvent.click(inList('Chili'));
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument());
    });
});

describe('Changing a planned meal', () => {
    it('replaces the slot, keeps the leftover Lunch, and offers nothing when that Lunch is filled', async () => {
        await renderPlanner();
        await openFilled('Soup');
        await userEvent.click(inList('Chili'));

        expect(await screen.findByTitle('Chili')).toBeInTheDocument();
        await waitFor(() => expect(panel()).not.toBeInTheDocument());
        expect(ids()).toEqual([1, 2, 3, 4, 5, 6]);
        expect(server.fake.rows.map(row => row.recipe_id)).toEqual([3, 3, 1, 1, 2, 2]);
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('still offers leftovers for the new Dinner when the Lunch is free', async () => {
        await renderPlanner(SUNDAY_DINNER);
        await openFilled('Soup');
        await userEvent.click(inList('Chili'));
        expect(await screen.findByRole('alertdialog', { name: 'Add leftovers?' })).toBeInTheDocument();
    });

    it('saves once on a double tap', async () => {
        await renderPlanner([]);
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        const chili = inList('Chili');
        act(() => { chili.click(); chili.click(); });
        await screen.findByTitle('Chili');
        expect(server.fake.rows).toHaveLength(2);
    });

    it('stops on a meal another device swapped, shows it, and replaces it on the next pick', async () => {
        await renderPlanner(SUNDAY_DINNER);
        await openFilled('Soup');
        server.fake.rows = SUNDAY_DINNER.map(row => ({ ...row, recipe_id: 2 }));
        await userEvent.click(inList('Chili'));

        expect(await screen.findByRole('alert')).toHaveTextContent('It is now Tacos.');
        expect(server.fake.writes).toEqual([]);
        await userEvent.click(inList('Chili'));
        expect(await screen.findByTitle('Chili')).toBeInTheDocument();
        expect(server.fake.rows).toHaveLength(2);
    });
});

describe('a click beside an open panel', () => {
    it('closes it, and does not open the meal that was clicked', async () => {
        await renderPlanner();
        await userEvent.click(await screen.findByTitle('Soup'));
        const recipePanel = () => screen.queryByTitle('Exit recipe panel');
        expect(recipePanel()).toBeInTheDocument();
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        expect(recipePanel()).not.toBeInTheDocument();
        expect(panel()).not.toBeInTheDocument();
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        expect(panel()).toBeInTheDocument();
    });

    it('leaves it open for a click inside, and for the change from the recipe to the meal picker', async () => {
        await renderPlanner();
        await openFilled('Soup');
        expect(panel()).toBeInTheDocument();
        await userEvent.type(screen.getByPlaceholderText('Search meals...'), 'Ta');
        expect(panel()).toBeInTheDocument();
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        expect(panel()).not.toBeInTheDocument();
    });
});
