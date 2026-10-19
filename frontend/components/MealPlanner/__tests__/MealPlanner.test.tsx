import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import MealPlanner from '@/components/MealPlanner/_MealPlanner';
import { MealPlan, User } from '@/types/MealPlanTypes';
import { mealPlanAPI } from '@/api/mealPlanAPI';
import { recipesAPI } from '@/api/recipesAPI';

vi.mock('@/api/mealPlanAPI', () => ({
    mealPlanAPI: { getMealPlansDateBounded: vi.fn(), createMealPlan: vi.fn() },
}));
vi.mock('@/api/recipesAPI', () => ({
    recipesAPI: { getRecipes: vi.fn(), getRecipe: vi.fn() },
}));

// The real panel is a search box over a recipe list; this suite only needs a
// way to trigger selectMeal, so a one-button stand-in keeps the test on the
// MealPlanner wiring rather than the panel's own UI.
vi.mock('@/components/MealPlanner/MealSelectionPanel/_MealSelectionPanel', () => ({
    default: ({ selectMeal }: { selectMeal: (recipe_id: number) => void }) => (
        <button type="button" onClick={() => selectMeal(1)}>Pick recipe</button>
    ),
}));

const getMealPlansDateBounded = vi.mocked(mealPlanAPI.getMealPlansDateBounded);
const createMealPlan = vi.mocked(mealPlanAPI.createMealPlan);
const getRecipes = vi.mocked(recipesAPI.getRecipes);

const USERS: User[] = [{ id: 1, name: 'Sam' }];
const CREATED_MEAL_PLAN: MealPlan = {
    id: 1,
    date: new Date('2026-09-06T00:00:00Z'),
    mealOfDay: 'Breakfast',
    recipe_id: 1,
    user_id: 1,
};

function renderPlanner() {
    return render(<MealPlanner users={USERS} recipeKinds={[]} />);
}

beforeEach(() => {
    vi.clearAllMocks();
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
