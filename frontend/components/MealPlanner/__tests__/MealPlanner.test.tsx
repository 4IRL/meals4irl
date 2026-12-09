import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';

import MealPlanner from '@/components/MealPlanner/_MealPlanner';
import { GroceryGenerateResult, MealPlan, Recipe, RecipeKind, User } from '@/types/MealPlanTypes';
import { groceryAPI } from '@/api/groceryAPI';
import { mealPlanAPI } from '@/api/mealPlanAPI';
import { recipesAPI } from '@/api/recipesAPI';
import { LEFTOVER_LUNCH_FAILURE_MESSAGE } from '@/components/MealPlanner/_MealPlannerFunctions/APIFunctions';

vi.mock('@/api/mealPlanAPI', () => ({
    mealPlanAPI: { getMealPlansDateBounded: vi.fn(), createMealPlan: vi.fn() },
}));
vi.mock('@/api/recipesAPI', () => ({
    recipesAPI: { getRecipes: vi.fn(), getRecipe: vi.fn(), updateRecipe: vi.fn() },
}));
vi.mock('@/api/groceryAPI', () => ({ groceryAPI: { generateGroceryList: vi.fn() } }));

// The real panel is a search box over a recipe list; this suite only needs a
// way to trigger selectMeal and open the create modal, so a two-button
// stand-in keeps the test on the MealPlanner wiring rather than the panel's own UI.
vi.mock('@/components/MealPlanner/MealSelectionPanel/_MealSelectionPanel', () => ({
    default: ({ selectMeal, setShowCreateRecipeModal }: {
        selectMeal: (recipe_id: number) => void;
        setShowCreateRecipeModal: (show: boolean) => void;
    }) => (
        <>
            <button type="button" onClick={() => selectMeal(1)}>Pick recipe</button>
            <button type="button" onClick={() => setShowCreateRecipeModal(true)}>New recipe</button>
        </>
    ),
}));

const getMealPlansDateBounded = vi.mocked(mealPlanAPI.getMealPlansDateBounded);
const createMealPlan = vi.mocked(mealPlanAPI.createMealPlan);
const getRecipes = vi.mocked(recipesAPI.getRecipes);
const updateRecipe = vi.mocked(recipesAPI.updateRecipe);
const generateGroceryList = vi.mocked(groceryAPI.generateGroceryList);

const EMPTY_GENERATE_RESULT: GroceryGenerateResult = {
    lines: [], manualConflicts: [], unresolved: [], sufficient: true, reset: [],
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

function renderPlanner(
    onGroceryListGenerated?: (result: GroceryGenerateResult) => void,
    recipeKinds: RecipeKind[] = [],
) {
    return render(
        <MealPlanner users={USERS} recipeKinds={recipeKinds} onGroceryListGenerated={onGroceryListGenerated} />
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations, so a deferred or rejection queued by
    // one generate test must be reset here before the next.
    generateGroceryList.mockReset();
    generateGroceryList.mockResolvedValue(EMPTY_GENERATE_RESULT);
    getRecipes.mockResolvedValue([]);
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
        render(<MealPlanner users={TWO_USERS} recipeKinds={[]} />);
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

    async function openCreateModalFromEmptyCell() {
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        await userEvent.click(screen.getByRole('button', { name: 'New recipe' }));
        expect(screen.getByRole('heading', { name: 'Add New Recipe' })).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'Recipe Title' })).toHaveValue('');
    }

    it('opens a prefilled editor, and Escape resets the modal to create mode', async () => {
        await openEditor();
        expect(screen.getByRole('textbox', { name: 'Recipe Title' })).toHaveValue('Baked Cod');

        await userEvent.keyboard('{Escape}');
        await waitFor(() => expect(screen.queryByRole('heading', { name: 'Edit Recipe' })).not.toBeInTheDocument());

        await openCreateModalFromEmptyCell();
    });

    // Cancel closes through CreateRecipeModal's own prop, and the panel's
    // X is the raw setter, so this path only resets if the modal gets the wrapper.
    it('Cancel closes the editor, keeps the panel open, and resets the mode', async () => {
        await openEditor();

        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByRole('heading', { name: 'Edit Recipe' })).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'Baked Cod' })).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'Exit recipe panel' }));
        await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Baked Cod' })).not.toBeInTheDocument());

        await openCreateModalFromEmptyCell();
    });

    // The panel stays open and shows the PUT response after a save.
    it('Save updates the still-open recipe panel', async () => {
        updateRecipe.mockResolvedValue({ ...RECIPE, title: 'Cod Bake' });
        await openEditor();

        await userEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByRole('heading', { level: 2, name: 'Cod Bake' })).toBeInTheDocument();
    });
});
