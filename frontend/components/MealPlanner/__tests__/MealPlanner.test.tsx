import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';
import type { ComponentProps } from 'react';

import MealPlanner from '@/components/MealPlanner/_MealPlanner';
import { GroceryGenerateResult, MealPlan, Recipe, RecipeKind, User } from '@/types/MealPlanTypes';
import { groceryAPI } from '@/api/groceryAPI';
import { mealPlanAPI } from '@/api/mealPlanAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import { LEFTOVER_LUNCH_FAILURE_MESSAGE } from '@/components/MealPlanner/_MealPlannerFunctions/APIFunctions';
import { slotOfCreates } from '@/test-utils/fakeMealPlans';
import { draftStep, recipeDraft } from '@/test-utils/recipeDraft';
import { usePlannerWeek } from '@/hooks/usePlannerWeek';
import { addWeeks, formatWeekRange, startOfWeek } from '@/lib/weeks';

vi.mock('@/api/mealPlanAPI', () => ({
    // Every slot here starts empty; ClearAndReplace.test.tsx covers filled ones.
    mealPlanAPI: { getMealPlansDateBounded: vi.fn(), createMealPlan: vi.fn(), getSlotMealPlans: vi.fn() },
}));
vi.mock('@/api/dailyNoteAPI', () => ({ dailyNoteAPI: { getDailyNotes: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/api/recipesAPI', () => ({
    recipesAPI: { getRecipes: vi.fn(), getRecipe: vi.fn(), updateRecipe: vi.fn(), draftRecipe: vi.fn(), createRecipe: vi.fn() },
}));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/api/groceryAPI', () => ({ groceryAPI: { generateGroceryList: vi.fn() } }));

// The real panel is a search box over a recipe list; this suite only needs a
// way to trigger selectMeal and add a recipe, so a two-button
// stand-in keeps the test on the MealPlanner wiring rather than the panel's own UI.
vi.mock('@/components/MealPlanner/MealSelectionPanel/_MealSelectionPanel', () => ({
    default: ({ selectMeal, onAddRecipe }: {
        selectMeal: (recipe_id: number) => void;
        onAddRecipe: () => void;
    }) => (
        <>
            <button type="button" onClick={() => selectMeal(1)}>Pick recipe</button>
            <button type="button" onClick={onAddRecipe}>Add New Recipe</button>
        </>
    ),
}));

const getMealPlansDateBounded = vi.mocked(mealPlanAPI.getMealPlansDateBounded);
const createMealPlan = vi.mocked(mealPlanAPI.createMealPlan);
const getRecipes = vi.mocked(recipesAPI.getRecipes);
const updateRecipe = vi.mocked(recipesAPI.updateRecipe);
const generateGroceryList = vi.mocked(groceryAPI.generateGroceryList);

const EMPTY_GENERATE_RESULT: GroceryGenerateResult = {
    lines: [], lowered: [], removed: [], notNeeded: [], coversFrom: '2026-12-06', coversTo: '2026-12-12',
    manualConflicts: [], unresolved: [], sufficient: true, reset: [],
};

const USERS: User[] = [{ id: 1, name: 'Sam' }];
const CREATED_MEAL_PLAN: MealPlan = {
    id: 1,
    date: new Date('2026-09-06T00:00:00Z'),
    mealOfDay: 'Breakfast',
    recipe_id: 1,
    user_id: 1,
    leftover: false,
};

// The planner takes its week from M4I; the harness supplies the real hook so
// the week controls work end to end.
const PlannerHarness = (props: Omit<ComponentProps<typeof MealPlanner>, 'week'>) => {
    const week = usePlannerWeek();
    return <MealPlanner {...props} week={week} />;
};

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

function renderPlanner(
    onGroceryListGenerated?: (result: GroceryGenerateResult) => void,
    recipeKinds: RecipeKind[] = [],
) {
    return render(
        <PlannerHarness users={USERS} recipeKinds={recipeKinds} onGroceryListGenerated={onGroceryListGenerated} />
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations, so a deferred or rejection queued by
    // one generate test must be reset here before the next.
    generateGroceryList.mockReset();
    generateGroceryList.mockResolvedValue(EMPTY_GENERATE_RESULT);
    // Reset drops queues leaked from an earlier test; the default covers the
    // extra fetch each week change makes. Per-test ...Once queues still win.
    getMealPlansDateBounded.mockReset();
    getMealPlansDateBounded.mockResolvedValue([]);
    getRecipes.mockResolvedValue([]);
    vi.mocked(mealPlanAPI.getSlotMealPlans).mockImplementation(slotOfCreates(() => createMealPlan.mock.calls.map(([plan]) => plan)));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('MealPlanner meal-plan fetch wiring', () => {
    it('shows the error view with a working Retry when the initial fetch fails', async () => {
        getMealPlansDateBounded
            .mockRejectedValueOnce(new Error('Network request failed'))
            .mockResolvedValueOnce([]);

        renderPlanner();

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Network request failed');
        expect(screen.queryAllByText('Add Meal')).toHaveLength(0);

        await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

        expect(await screen.findAllByText('Add Meal')).toHaveLength(21);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    // Regression: the post-create refetch briefly shared the grid's loading flag,
    // so every meal pick replaced all 21 cells with the loading placeholder.
    it('keeps the cells on screen while a meal pick refetches the week', async () => {
        getMealPlansDateBounded.mockResolvedValueOnce([]);
        createMealPlan.mockResolvedValue(CREATED_MEAL_PLAN);

        renderPlanner();
        const cells = await screen.findAllByText('Add Meal');
        await userEvent.click(cells[0]);

        let resolveRefetch: (plans: never[]) => void = () => undefined;
        getMealPlansDateBounded.mockReturnValueOnce(new Promise((resolve) => { resolveRefetch = resolve; }));
        await userEvent.click(screen.getByRole('button', { name: 'Pick recipe' }));

        await waitFor(() => expect(getMealPlansDateBounded).toHaveBeenCalledTimes(2));
        expect(screen.getAllByText('Add Meal')).toHaveLength(21);
        expect(screen.queryByText('Loading meal plans...')).not.toBeInTheDocument();

        resolveRefetch([]);

        await waitFor(() => expect(screen.queryByRole('button', { name: 'Pick recipe' })).not.toBeInTheDocument());
        expect(screen.getAllByText('Add Meal')).toHaveLength(21);
    });

    it('shows a leftover-lunch failure as a notice above a still-visible grid', async () => {
        getMealPlansDateBounded
            .mockResolvedValueOnce([])
            .mockRejectedValueOnce(new Error('lookup down'))
            .mockResolvedValueOnce([]);
        createMealPlan.mockResolvedValue(CREATED_MEAL_PLAN);

        renderPlanner();
        const cells = await screen.findAllByText('Add Meal');
        // Row order is Breakfast, Lunch, Dinner, so index 2 is Sunday's Dinner.
        await userEvent.click(cells[2]);
        await userEvent.click(screen.getByRole('button', { name: 'Pick recipe' }));

        const notice = await screen.findByRole('alert');
        expect(notice).toHaveTextContent(LEFTOVER_LUNCH_FAILURE_MESSAGE);
        expect(notice).not.toHaveTextContent("Couldn't load this week's meal plans");
        const gridCells = screen.getAllByText('Add Meal');
        expect(gridCells).toHaveLength(21);
        expect(notice.compareDocumentPosition(gridCells[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
});

describe('MealPlanner leftover offer dialog', () => {
    const TWO_USERS: User[] = [{ id: 1, name: 'Sam' }, { id: 2, name: 'Alex' }];
    // The planner shows the current week; Sunday's dinner offers Tuesday's lunch.
    const sunday = new Date();
    sunday.setDate(sunday.getDate() - sunday.getDay());
    const tuesday = new Date(sunday);
    tuesday.setDate(sunday.getDate() + 2);
    const tuesdayKey = dayjs(tuesday).format('YYYY-MM-DD');
    const tuesdayLabel = dayjs(tuesday).format('ddd M/D');

    function lunchRow(id: number, user_id: number): MealPlan {
        return { id, date: tuesdayKey, mealOfDay: 'Lunch', recipe_id: 3, user_id, leftover: false } as unknown as MealPlan;
    }

    function leftoverCreates() {
        return createMealPlan.mock.calls.map(([plan]) => plan).filter((plan) => plan.leftover === true);
    }

    // Initial load, then the target-day lookup returns `lookup`; every later fetch is empty.
    async function pickSundayDinner(lookup: MealPlan[] = []) {
        getMealPlansDateBounded.mockResolvedValueOnce([]).mockResolvedValueOnce(lookup).mockResolvedValue([]);
        createMealPlan.mockResolvedValue(CREATED_MEAL_PLAN);
        render(<PlannerHarness users={TWO_USERS} recipeKinds={[]} />);
        const cells = await screen.findAllByText('Add Meal');
        // Row order is Breakfast, Lunch, Dinner, so index 2 is Sunday's Dinner.
        await userEvent.click(cells[2]);
        await userEvent.click(screen.getByRole('button', { name: 'Pick recipe' }));
        return screen.findByRole('alertdialog', { name: 'Add leftovers?' });
    }

    it('shows the dialog with the date, a checked box per user to fill, and the skipped line', async () => {
        const dialog = await pickSundayDinner([lunchRow(5, 2)]);

        expect(dialog).toHaveTextContent(`Lunch on ${tuesdayLabel} for:`);
        expect(screen.getByRole('checkbox', { name: 'Sam' })).toBeChecked();
        expect(screen.queryByRole('checkbox', { name: 'Alex' })).not.toBeInTheDocument();
        expect(dialog).toHaveTextContent('Skipped (lunch already planned): Alex.');
        expect(screen.getByRole('button', { name: 'Add leftovers' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
        // Only the dinners are written until the dialog is confirmed.
        expect(leftoverCreates()).toHaveLength(0);
    });

    it('creates leftover lunches only for the checked users on confirm, then closes with no notice', async () => {
        await pickSundayDinner();

        expect(screen.getByRole('checkbox', { name: 'Sam' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Alex' })).toBeChecked();
        expect(screen.queryByText(/Skipped/)).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('checkbox', { name: 'Sam' }));
        await userEvent.click(screen.getByRole('button', { name: 'Add leftovers' }));

        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
        expect(leftoverCreates()).toHaveLength(1);
        expect(leftoverCreates()[0]).toMatchObject({ mealOfDay: 'Lunch', recipe_id: 1, user_id: 2, leftover: true });
        expect(dayjs(leftoverCreates()[0].date).format('YYYY-MM-DD')).toBe(tuesdayKey);
        // Initial load, target lookup, post-dinner refetch, post-lunch refetch.
        expect(getMealPlansDateBounded).toHaveBeenCalledTimes(4);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('disables Add leftovers when every box is unchecked', async () => {
        await pickSundayDinner();

        await userEvent.click(screen.getByRole('checkbox', { name: 'Sam' }));
        await userEvent.click(screen.getByRole('checkbox', { name: 'Alex' }));

        expect(screen.getByRole('button', { name: 'Add leftovers' })).toBeDisabled();
    });

    it('writes nothing more when the offer is skipped', async () => {
        await pickSundayDinner();

        await userEvent.click(screen.getByRole('button', { name: 'Skip' }));

        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(createMealPlan).toHaveBeenCalledTimes(2);
        expect(leftoverCreates()).toHaveLength(0);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('closes the dialog and shows the notice above a still-visible grid when a leftover POST fails, then clears it on the next pick', async () => {
        await pickSundayDinner();
        createMealPlan.mockRejectedValueOnce(new Error('boom'));

        await userEvent.click(screen.getByRole('button', { name: 'Add leftovers' }));

        const notice = await screen.findByRole('alert');
        expect(notice).toHaveTextContent(LEFTOVER_LUNCH_FAILURE_MESSAGE);
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        const gridCells = screen.getAllByText('Add Meal');
        expect(gridCells).toHaveLength(21);
        expect(notice.compareDocumentPosition(gridCells[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        // Sunday's Breakfast: no offer, and the pick clears the notice.
        await userEvent.click(gridCells[0]);
        await userEvent.click(screen.getByRole('button', { name: 'Pick recipe' }));
        await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
});

describe('MealPlanner recipe fetch wiring', () => {
    // Regression: a failed recipe load used to report only to console.error,
    // leaving the grid cells and the selection list empty with no explanation.
    it('shows a recipe error above the grid with a working Retry when the recipe load fails', async () => {
        getMealPlansDateBounded.mockResolvedValue([]);
        getRecipes
            .mockRejectedValueOnce(new Error('Network request failed'))
            .mockResolvedValueOnce([]);

        renderPlanner();

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent("Couldn't load recipes: Network request failed");
        // The meal plans loaded fine, so the grid stays on screen under the banner.
        expect(await screen.findAllByText('Add Meal')).toHaveLength(21);

        await userEvent.click(screen.getByRole('button', { name: 'Retry loading recipes' }));

        await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
        expect(getRecipes).toHaveBeenCalledTimes(2);
        expect(screen.getAllByText('Add Meal')).toHaveLength(21);
    });
});

describe('MealPlanner dual fetch failure', () => {
    // Both loads can fail together when the backend is down: each error gets its
    // own alert and Retry, and retrying one load clears only that load's error.
    const RECIPE_ALERT = "Couldn't load recipes: Recipes down";
    const MEAL_PLAN_ALERT = "Couldn't load this week's meal plans: Meal plans down";

    async function renderWithBothLoadsFailing() {
        getMealPlansDateBounded
            .mockRejectedValueOnce(new Error('Meal plans down'))
            .mockResolvedValueOnce([]);
        getRecipes
            .mockRejectedValueOnce(new Error('Recipes down'))
            .mockResolvedValueOnce([]);

        renderPlanner();

        await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
        const alertTexts = screen.getAllByRole('alert').map((alert) => alert.textContent);
        expect(alertTexts).toEqual(expect.arrayContaining([RECIPE_ALERT, MEAL_PLAN_ALERT]));
    }

    it('clears only the meal-plan error when the grid Retry is clicked first', async () => {
        await renderWithBothLoadsFailing();

        await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

        expect(await screen.findAllByText('Add Meal')).toHaveLength(21);
        expect(screen.getByRole('alert')).toHaveTextContent(RECIPE_ALERT);
        expect(getRecipes).toHaveBeenCalledTimes(1);

        await userEvent.click(screen.getByRole('button', { name: 'Retry loading recipes' }));

        await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
        expect(getMealPlansDateBounded).toHaveBeenCalledTimes(2);
        expect(getRecipes).toHaveBeenCalledTimes(2);
        expect(screen.getAllByText('Add Meal')).toHaveLength(21);
    });

    it('clears only the recipe error when the recipe Retry is clicked first', async () => {
        await renderWithBothLoadsFailing();

        await userEvent.click(screen.getByRole('button', { name: 'Retry loading recipes' }));

        await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(1));
        expect(screen.getByRole('alert')).toHaveTextContent(MEAL_PLAN_ALERT);
        expect(screen.queryAllByText('Add Meal')).toHaveLength(0);
        expect(getRecipes).toHaveBeenCalledTimes(2);
        expect(getMealPlansDateBounded).toHaveBeenCalledTimes(1);

        await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

        expect(await screen.findAllByText('Add Meal')).toHaveLength(21);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(getMealPlansDateBounded).toHaveBeenCalledTimes(2);
    });
});

describe('MealPlanner "Generate grocery list"', () => {
    const GENERATE = 'Generate grocery list';

    it("generates the visible week's list and hands the result to onGroceryListGenerated", async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            // A Wednesday: the visible week starts on Sunday 2026-12-06.
            vi.setSystemTime(new Date(2026, 11, 9, 12));
            const result: GroceryGenerateResult = { ...EMPTY_GENERATE_RESULT, sufficient: false };
            generateGroceryList.mockResolvedValueOnce(result);
            getMealPlansDateBounded.mockResolvedValue([]);
            const onGenerated = vi.fn();

            renderPlanner(onGenerated);
            await screen.findAllByText('Add Meal');
            await userEvent.click(screen.getByRole('button', { name: GENERATE }));

            await waitFor(() => expect(onGenerated).toHaveBeenCalledWith(result));
            expect(onGenerated).toHaveBeenCalledTimes(1);
            expect(generateGroceryList).toHaveBeenCalledTimes(1);
            const startDate = generateGroceryList.mock.calls[0][0];
            expect(startDate.toLocaleDateString('en-CA')).toBe('2026-12-06');
        } finally {
            vi.useRealTimers();
        }
    });

    it('disables the button and reads "Generating…" while the request is pending', async () => {
        let resolveGenerate: (result: GroceryGenerateResult) => void = () => undefined;
        generateGroceryList.mockReturnValueOnce(new Promise((resolve) => { resolveGenerate = resolve; }));
        getMealPlansDateBounded.mockResolvedValue([]);
        const onGenerated = vi.fn();

        renderPlanner(onGenerated);
        await screen.findAllByText('Add Meal');
        await userEvent.click(screen.getByRole('button', { name: GENERATE }));

        const pending = await screen.findByRole('button', { name: 'Generating…' });
        expect(pending).toBeDisabled();
        expect(onGenerated).not.toHaveBeenCalled();

        resolveGenerate(EMPTY_GENERATE_RESULT);

        expect(await screen.findByRole('button', { name: GENERATE })).toBeEnabled();
        expect(onGenerated).toHaveBeenCalledWith(EMPTY_GENERATE_RESULT);
    });

    it('shows an alert beside the button on failure and does not call onGroceryListGenerated', async () => {
        generateGroceryList.mockRejectedValueOnce(new Error('Backend down'));
        getMealPlansDateBounded.mockResolvedValue([]);
        const onGenerated = vi.fn();

        renderPlanner(onGenerated);
        await screen.findAllByText('Add Meal');
        await userEvent.click(screen.getByRole('button', { name: GENERATE }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            "Couldn't generate the grocery list: Backend down"
        );
        expect(onGenerated).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: GENERATE })).toBeEnabled();
    });

    it('clears the failure alert when a retry succeeds', async () => {
        generateGroceryList.mockRejectedValueOnce(new Error('Backend down'));
        getMealPlansDateBounded.mockResolvedValue([]);
        const onGenerated = vi.fn();

        renderPlanner(onGenerated);
        await screen.findAllByText('Add Meal');
        await userEvent.click(screen.getByRole('button', { name: GENERATE }));
        await screen.findByRole('alert');

        await userEvent.click(screen.getByRole('button', { name: GENERATE }));

        await waitFor(() => expect(onGenerated).toHaveBeenCalledWith(EMPTY_GENERATE_RESULT));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
});

describe('MealPlanner recipe edit wiring', () => {
    const RECIPE = { id: 1, title: 'Baked Cod', abbreviation: 'BC', recipe_kind_id: 1, lastAssigned: '2026-09-01' } as Recipe;
    const RECIPE_KINDS: RecipeKind[] = [{ id: 1, name: 'Fish', color: '#3366ff' }];

    beforeEach(() => {
        getRecipes.mockResolvedValue([RECIPE]);
        vi.mocked(recipesAPI.getRecipe).mockResolvedValue(RECIPE);
        // getMealPlan matches by weekday and meal only, so any date fills
        // exactly one Dinner cell of the rendered week.
        getMealPlansDateBounded.mockResolvedValue([
            { id: 1, date: new Date(), mealOfDay: 'Dinner', recipe_id: 1, user_id: 1, leftover: false },
        ]);
    });

    async function openEditor() {
        renderPlanner(undefined, RECIPE_KINDS);
        await userEvent.click(await screen.findByText('Baked Cod'));
        await userEvent.click(await screen.findByRole('button', { name: 'Edit recipe' }));
        expect(screen.getByRole('heading', { name: 'Edit Recipe' })).toBeInTheDocument();
    }

    it('opens a prefilled editor, and Escape closes it', async () => {
        await openEditor();
        expect(screen.getByRole('textbox', { name: 'Recipe Title' })).toHaveValue('Baked Cod');

        await userEvent.keyboard('{Escape}');
        await waitFor(() => expect(screen.queryByRole('heading', { name: 'Edit Recipe' })).not.toBeInTheDocument());
    });

    it('Cancel closes the editor and keeps the panel open', async () => {
        await openEditor();

        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByRole('heading', { name: 'Edit Recipe' })).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'Baked Cod' })).toBeInTheDocument();
    });

    // The panel stays open and shows the PUT response after a save.
    it('Save updates the still-open recipe panel', async () => {
        updateRecipe.mockResolvedValue({ ...RECIPE, title: 'Cod Bake' });
        await openEditor();

        await userEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByRole('heading', { level: 2, name: 'Cod Bake' })).toBeInTheDocument();
    });

    // Discarding after a save with no answer reads the recipe again; that answer can come late.
    it.each([
        ['another recipe is open by then', true], ['it is still open', false],
    ])('a late re-read after Discard, when %s', async (_when, switched) => {
        const salt = { id: 1, order: 0, ingredient_id: 1, qty: 1, unit: 'g', ingredient: { id: 1, name: 'salt' } };
        const cod = { ...RECIPE, recipeIngredients: [salt, { ...salt, id: 2, order: 1, qty: 2 }] };
        const other = { ...RECIPE, id: 2, title: 'Soup' };
        getRecipes.mockResolvedValue([RECIPE, other]);
        const getRecipe = vi.mocked(recipesAPI.getRecipe);
        getRecipe.mockImplementation(async id => (id === 1 ? cod : other));
        getMealPlansDateBounded.mockResolvedValue([
            { id: 1, date: new Date(), mealOfDay: 'Dinner', recipe_id: 1, user_id: 1, leftover: false },
            { id: 2, date: new Date(), mealOfDay: 'Lunch', recipe_id: 2, user_id: 1, leftover: false },
        ]);
        await openEditor();
        await userEvent.click(await screen.findByRole('button', { name: 'Move 1 g salt down' }));
        updateRecipe.mockRejectedValueOnce(new Error('network'));
        getRecipe.mockRejectedValueOnce(new Error('network'));
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));
        await screen.findByText(/may be stored or not/);

        let answer: (recipe: Recipe) => void = () => undefined;
        getRecipe.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
        if (switched) {
            await userEvent.keyboard('{Escape}');
            await userEvent.click(await screen.findByText('Soup'));
            await screen.findByRole('heading', { level: 2, name: 'Soup' });
        }
        await act(async () => answer({ ...cod, title: 'Cod Bake' }));
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(switched ? 'Soup' : 'Cod Bake');
    });
});

describe('week selector', () => {
    const thisSunday = () => startOfWeek(new Date());
    const sundayKey = (date: Date) => date.toLocaleDateString('en-CA');
    const lastFetchedWeek = () => {
        const calls = getMealPlansDateBounded.mock.calls;
        return sundayKey(calls[calls.length - 1][0]);
    };
    const weekLabel = () => {
        const label = document.querySelector('[aria-live="polite"]');
        if (!label) throw new Error('No aria-live week label');
        return label;
    };
    const nextWeekButton = () => screen.getByRole('button', { name: 'Next week' });

    it('shows the arrows and the live week label, with no "This week" button on the current week', async () => {
        renderPlanner();
        await screen.findAllByText('Add Meal');

        expect(screen.getByRole('button', { name: 'Previous week' })).toBeInTheDocument();
        expect(nextWeekButton()).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'This week' })).not.toBeInTheDocument();
        expect(weekLabel()).toHaveTextContent(formatWeekRange(thisSunday(), new Date()));
    });

    it('"Next week" fetches next week and shows "This week", which returns and focuses "Next week"', async () => {
        renderPlanner();
        await screen.findAllByText('Add Meal');
        const nextSunday = addWeeks(thisSunday(), 1);

        await userEvent.click(nextWeekButton());

        await waitFor(() => expect(lastFetchedWeek()).toBe(sundayKey(nextSunday)));
        expect(weekLabel()).toHaveTextContent(formatWeekRange(nextSunday, new Date()));
        await userEvent.click(screen.getByRole('button', { name: 'This week' }));

        await waitFor(() => expect(lastFetchedWeek()).toBe(sundayKey(thisSunday())));
        expect(weekLabel()).toHaveTextContent(formatWeekRange(thisSunday(), new Date()));
        expect(screen.queryByRole('button', { name: 'This week' })).not.toBeInTheDocument();
        expect(document.activeElement).toBe(nextWeekButton());
    });

    it('moves focus to "Next week" when a focused "This week" hides without a click (idle reset, Sunday rollover)', async () => {
        const weekAt = (offset: number) => {
            const start = addWeeks(thisSunday(), offset);
            return {
                start, offset, isCurrent: offset === 0, label: formatWeekRange(start, new Date()),
                previous: vi.fn(), next: vi.fn(), reset: vi.fn(),
            };
        };
        const { rerender } = render(<MealPlanner users={USERS} recipeKinds={[]} week={weekAt(1)} />);
        await screen.findAllByText('Add Meal');
        act(() => screen.getByRole('button', { name: 'This week' }).focus());

        rerender(<MealPlanner users={USERS} recipeKinds={[]} week={weekAt(0)} />);

        expect(screen.queryByRole('button', { name: 'This week' })).not.toBeInTheDocument();
        expect(document.activeElement).toBe(nextWeekButton());
        await screen.findAllByText('Add Meal');
    });

    it('gives every week control a 48 px tap target', async () => {
        renderPlanner();
        await screen.findAllByText('Add Meal');
        await userEvent.click(nextWeekButton());

        for (const name of ['Previous week', 'Next week', 'This week']) {
            const control = screen.getByRole('button', { name });
            expect(control).toHaveClass('min-h-12');
            expect(control).toHaveClass('min-w-12');
        }
    });

    it('"Previous week" fetches and labels last week and shows "This week"', async () => {
        renderPlanner();
        await screen.findAllByText('Add Meal');
        const lastSunday = addWeeks(thisSunday(), -1);

        await userEvent.click(screen.getByRole('button', { name: 'Previous week' }));

        await waitFor(() => expect(lastFetchedWeek()).toBe(sundayKey(lastSunday)));
        expect(weekLabel()).toHaveTextContent(formatWeekRange(lastSunday, new Date()));
        expect(screen.getByRole('button', { name: 'This week' })).toBeInTheDocument();
    });

    it('drops a late response for a week the planner has left', async () => {
        const RECIPE = { id: 7, title: 'Stale Shakshuka', abbreviation: 'SS', recipe_kind_id: 1, lastAssigned: '2026-09-01' } as Recipe;
        getRecipes.mockResolvedValue([RECIPE]);
        const current = createDeferred<MealPlan[]>();
        const next = createDeferred<MealPlan[]>();
        getMealPlansDateBounded
            .mockImplementationOnce(() => current.promise)
            .mockImplementationOnce(() => next.promise);
        const staleRow = {
            id: 9, date: sundayKey(thisSunday()), mealOfDay: 'Breakfast', recipe_id: 7, user_id: 1, leftover: false,
        } as unknown as MealPlan;

        renderPlanner();
        await userEvent.click(nextWeekButton());
        await act(async () => { next.resolve([]); await next.promise; });
        await act(async () => { current.resolve([staleRow]); await current.promise; });

        expect(screen.queryByText('Stale Shakshuka')).not.toBeInTheDocument();
        expect(screen.getAllByText('Add Meal')).toHaveLength(21);
    });

    it('reloads the selected week after a meal pick on another week', async () => {
        createMealPlan.mockResolvedValue(CREATED_MEAL_PLAN);
        renderPlanner();
        await screen.findAllByText('Add Meal');
        await userEvent.click(nextWeekButton());
        const nextSunday = addWeeks(thisSunday(), 1);
        await waitFor(() => expect(lastFetchedWeek()).toBe(sundayKey(nextSunday)));
        const cells = await screen.findAllByText('Add Meal');

        await userEvent.click(cells[0]);
        await userEvent.click(screen.getByRole('button', { name: 'Pick recipe' }));

        await waitFor(() => expect(createMealPlan).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(getMealPlansDateBounded).toHaveBeenCalledTimes(3));
        expect(lastFetchedWeek()).toBe(sundayKey(nextSunday));
    });

    it('a silent reload that is the latest request clears a placeholder left by the week fetch it superseded', async () => {
        renderPlanner();
        const cells = await screen.findAllByText('Add Meal');
        const create = createDeferred<MealPlan>();
        createMealPlan.mockImplementationOnce(() => create.promise);
        await userEvent.click(cells[0]);
        await userEvent.click(screen.getByRole('button', { name: 'Pick recipe' }));
        const week = createDeferred<MealPlan[]>();
        getMealPlansDateBounded.mockImplementationOnce(() => week.promise);

        await userEvent.click(nextWeekButton());
        expect(screen.getByText('Loading meal plans...')).toBeInTheDocument();
        await act(async () => { create.resolve(CREATED_MEAL_PLAN); await create.promise; });

        await waitFor(() => expect(screen.queryByText('Loading meal plans...')).not.toBeInTheDocument());
        expect(screen.getAllByText('Add Meal')).toHaveLength(21);
        await act(async () => { week.resolve([]); await week.promise; });
        expect(screen.getAllByText('Add Meal')).toHaveLength(21);
    });

    it('a meal pick still saving when the week changes opens no offer and leaves panels opened since', async () => {
        renderPlanner();
        const cells = await screen.findAllByText('Add Meal');
        const create = createDeferred<MealPlan>();
        createMealPlan.mockImplementationOnce(() => create.promise);
        // Row order is Breakfast, Lunch, Dinner, so index 2 is Sunday's Dinner.
        await userEvent.click(cells[2]);
        await userEvent.click(screen.getByRole('button', { name: 'Pick recipe' }));

        await userEvent.click(nextWeekButton());
        await userEvent.click((await screen.findAllByText('Add Meal'))[0]);
        expect(screen.getByRole('button', { name: 'Pick recipe' })).toBeInTheDocument();
        await act(async () => { create.resolve(CREATED_MEAL_PLAN); await create.promise; });

        // Initial load, next week, the leftover lookup, the reload.
        await waitFor(() => expect(getMealPlansDateBounded).toHaveBeenCalledTimes(4));
        await act(async () => {});
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Pick recipe' })).toBeInTheDocument();
    });

    it('closes an open meal-selection panel on a week change', async () => {
        renderPlanner();
        const cells = await screen.findAllByText('Add Meal');
        await userEvent.click(cells[0]);
        expect(screen.getByRole('button', { name: 'Pick recipe' })).toBeInTheDocument();

        await userEvent.click(nextWeekButton());

        await waitFor(() => expect(screen.queryByRole('button', { name: 'Pick recipe' })).not.toBeInTheDocument());
    });

    it('leaves the recipe import open on a week change', async () => {
        renderPlanner();
        const cells = await screen.findAllByText('Add Meal');
        await userEvent.click(cells[0]);
        await userEvent.click(screen.getByRole('button', { name: 'Add New Recipe' }));
        expect(screen.getByRole('dialog', { name: 'Import recipe' })).toBeInTheDocument();

        // The dialog hides the planner from assistive technology, so the button is found as hidden.
        await userEvent.click(screen.getByRole('button', { name: 'Next week', hidden: true }));

        await waitFor(() => expect(screen.queryByRole('button', { name: 'Pick recipe' })).not.toBeInTheDocument());
        expect(screen.getByRole('dialog', { name: 'Import recipe' })).toBeInTheDocument();
    });

    it('clears the leftover notice on a week change', async () => {
        getMealPlansDateBounded
            .mockResolvedValueOnce([])
            .mockRejectedValueOnce(new Error('lookup down'))
            .mockResolvedValueOnce([]);
        createMealPlan.mockResolvedValue(CREATED_MEAL_PLAN);
        renderPlanner();
        const cells = await screen.findAllByText('Add Meal');
        await userEvent.click(cells[2]);
        await userEvent.click(screen.getByRole('button', { name: 'Pick recipe' }));
        expect(await screen.findByRole('alert')).toHaveTextContent(LEFTOVER_LUNCH_FAILURE_MESSAGE);

        await userEvent.click(nextWeekButton());

        await waitFor(() => expect(screen.queryByText(LEFTOVER_LUNCH_FAILURE_MESSAGE)).not.toBeInTheDocument());
    });

    it('clears the Generate error on a week change', async () => {
        generateGroceryList.mockRejectedValueOnce(new Error('Backend down'));
        renderPlanner();
        await screen.findAllByText('Add Meal');
        await userEvent.click(screen.getByRole('button', { name: 'Generate grocery list' }));
        expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't generate the grocery list: Backend down");

        await userEvent.click(nextWeekButton());

        await waitFor(() => expect(screen.queryByText("Couldn't generate the grocery list: Backend down")).not.toBeInTheDocument());
    });

    it('generates the selected week, named by the live week label', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            // A Wednesday: this week starts on Sunday 2026-12-06, next week on 2026-12-13.
            vi.setSystemTime(new Date(2026, 11, 9, 12));
            const onGenerated = vi.fn();
            renderPlanner(onGenerated);
            await screen.findAllByText('Add Meal');

            await userEvent.click(nextWeekButton());
            const generate = screen.getByRole('button', { name: 'Generate grocery list' });
            await userEvent.click(generate);

            await waitFor(() => expect(onGenerated).toHaveBeenCalledWith(EMPTY_GENERATE_RESULT));
            expect(generateGroceryList).toHaveBeenCalledTimes(1);
            expect(sundayKey(generateGroceryList.mock.calls[0][0])).toBe('2026-12-13');
            const label = weekLabel();
            expect(label.id).not.toBe('');
            expect(generate.getAttribute('aria-describedby')).toBe(label.id);
            expect(label).toHaveTextContent(formatWeekRange(new Date(2026, 11, 13), new Date()));
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('MealPlanner recipe import', () => {
    it('opens from Add New Recipe, saves, reloads the recipes and leaves the meal panel open', async () => {
        vi.mocked(recipesAPI.draftRecipe).mockResolvedValue(recipeDraft({ title: 'Toast', instructions: [draftStep(['Toast it.'])] }));
        vi.mocked(ingredientsAPI.getIngredients).mockResolvedValue([]);
        vi.mocked(recipesAPI.createRecipe).mockResolvedValue({ id: 9, title: 'Toast', lastAssigned: '2026-01-01', recipe_kind_id: 1 });
        renderPlanner(undefined, [{ id: 1, name: 'veg', color: '#00ff00' }]);
        // Only the meal panel offers it, not the planner's toolbar.
        const cells = await screen.findAllByText('Add Meal');
        expect(screen.queryByRole('button', { name: /recipe/i })).not.toBeInTheDocument();
        await userEvent.click(cells[0]);

        await userEvent.click(screen.getByRole('button', { name: 'Add New Recipe' }));
        await userEvent.type(screen.getByRole('textbox'), 'Toast');
        await userEvent.click(screen.getByRole('button', { name: 'Read recipe' }));
        await userEvent.selectOptions(await screen.findByLabelText('Recipe kind'), 'veg');
        getRecipes.mockClear();
        await userEvent.click(screen.getByRole('button', { name: 'Save recipe' }));

        expect(await screen.findByText('Saved “Toast”')).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        // Once for the duplicate-title check, once to reload the list.
        expect(getRecipes).toHaveBeenCalledTimes(2);
        expect(screen.getByRole('button', { name: 'Pick recipe' })).toBeInTheDocument();
    });

    it('Escape closes the import only, not the meal panel behind it', async () => {
        renderPlanner();
        await userEvent.click((await screen.findAllByText('Add Meal'))[0]);
        await userEvent.click(screen.getByRole('button', { name: 'Add New Recipe' }));

        await userEvent.keyboard('{Escape}');

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(screen.getByRole('button', { name: 'Pick recipe' })).toBeInTheDocument();
    });
});
