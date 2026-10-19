import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import type { Dispatch, SetStateAction } from 'react';

import type { MealPlan, Recipe } from '@/types/MealPlanTypes';
import { fetchMealPlans, fetchRecipes, handleMealSelect } from '@/components/MealPlanner/_MealPlannerFunctions/APIFunctions';
import { mealPlanAPI } from '@/api/mealPlanAPI';
import { recipesAPI } from '@/api/recipesAPI';

vi.mock('@/api/mealPlanAPI', () => ({
    mealPlanAPI: { getMealPlansDateBounded: vi.fn(), createMealPlan: vi.fn() },
}));
vi.mock('@/api/recipesAPI', () => ({
    recipesAPI: { getRecipes: vi.fn() },
}));

const WEEK_START = new Date('2026-09-06T00:00:00Z');
const getMealPlansDateBounded = vi.mocked(mealPlanAPI.getMealPlansDateBounded);
const getRecipes = vi.mocked(recipesAPI.getRecipes);

let setMealPlans: Mock<Dispatch<SetStateAction<MealPlan[]>>>;
let setRecipes: Mock<Dispatch<SetStateAction<Recipe[]>>>;
let setLoading: Mock<Dispatch<SetStateAction<boolean>>>;
let setError: Mock<Dispatch<SetStateAction<string | null>>>;

function callFetchMealPlans() {
    return fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith: WEEK_START });
}

function callFetchRecipes() {
    return fetchRecipes({ setRecipes, setLoading, setError });
}

beforeEach(() => {
    vi.clearAllMocks();
    setMealPlans = vi.fn();
    setRecipes = vi.fn();
    setLoading = vi.fn();
    setError = vi.fn();
    // The failure paths log deliberately; keep the suite output readable.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('fetchMealPlans status reporting', () => {
    it('reports loading for the duration of the request', async () => {
        getMealPlansDateBounded.mockResolvedValue([]);

        await callFetchMealPlans();

        expect(setLoading.mock.calls).toEqual([[true], [false]]);
    });

    it('surfaces the failure message and stops loading when the request rejects', async () => {
        getMealPlansDateBounded.mockRejectedValue(new Error('Network request failed'));

        await callFetchMealPlans();

        expect(setError).toHaveBeenCalledWith('Network request failed');
        expect(setMealPlans).not.toHaveBeenCalled();
        expect(setLoading.mock.calls).toEqual([[true], [false]]);
    });

    it('falls back to a generic message when the rejection is not an Error', async () => {
        getMealPlansDateBounded.mockRejectedValue('socket hang up');

        await callFetchMealPlans();

        expect(setError).toHaveBeenCalledWith('Failed to load meal plan');
    });

    // Regression: the error used to clear only on success, so a retry kept the
    // stale message on screen (and Retry clickable) for its whole in-flight window.
    it('clears the previous error as soon as a new attempt starts', async () => {
        getMealPlansDateBounded.mockRejectedValueOnce(new Error('Network request failed'));
        await callFetchMealPlans();
        expect(setError).toHaveBeenLastCalledWith('Network request failed');

        let resolveRetry: (plans: never[]) => void = () => undefined;
        getMealPlansDateBounded.mockReturnValueOnce(new Promise((resolve) => { resolveRetry = resolve; }));
        const retry = callFetchMealPlans();

        expect(setError).toHaveBeenLastCalledWith(null);
        expect(setLoading).toHaveBeenLastCalledWith(true);

        resolveRetry([]);
        await retry;

        expect(setError).toHaveBeenLastCalledWith(null);
        expect(setLoading).toHaveBeenLastCalledWith(false);
    });
});

// fetchRecipes reports status the same way as fetchMealPlans; this block keeps
// the two fetchers from drifting apart.
describe('fetchRecipes status reporting', () => {
    it('reports loading for the duration of the request', async () => {
        getRecipes.mockResolvedValue([]);

        await callFetchRecipes();

        expect(setLoading.mock.calls).toEqual([[true], [false]]);
        expect(setRecipes).toHaveBeenCalledWith([]);
    });

    it('surfaces the failure message and stops loading when the request rejects', async () => {
        getRecipes.mockRejectedValue(new Error('Network request failed'));

        await callFetchRecipes();

        expect(setError).toHaveBeenCalledWith('Network request failed');
        expect(setRecipes).not.toHaveBeenCalled();
        expect(setLoading.mock.calls).toEqual([[true], [false]]);
    });

    it('falls back to a generic message when the rejection is not an Error', async () => {
        getRecipes.mockRejectedValue('socket hang up');

        await callFetchRecipes();

        expect(setError).toHaveBeenCalledWith('Failed to load recipes');
    });

    it('clears the previous error as soon as a new attempt starts', async () => {
        getRecipes.mockRejectedValueOnce(new Error('Network request failed'));
        await callFetchRecipes();
        expect(setError).toHaveBeenLastCalledWith('Network request failed');

        let resolveRetry: (recipes: never[]) => void = () => undefined;
        getRecipes.mockReturnValueOnce(new Promise((resolve) => { resolveRetry = resolve; }));
        const retry = callFetchRecipes();

        expect(setError).toHaveBeenLastCalledWith(null);
        expect(setLoading).toHaveBeenLastCalledWith(true);

        resolveRetry([]);
        await retry;

        expect(setError).toHaveBeenLastCalledWith(null);
        expect(setLoading).toHaveBeenLastCalledWith(false);
    });

    // The post-create reload intentionally passes no setLoading so the list is
    // not blanked while it refreshes; failure must still be reported.
    it('still reports failure when the caller passes no setLoading', async () => {
        getRecipes.mockRejectedValue(new Error('Network request failed'));

        await expect(fetchRecipes({ setRecipes, setError })).resolves.toBeNull();
        expect(setError).toHaveBeenCalledWith('Network request failed');
        expect(setRecipes).not.toHaveBeenCalled();
    });
});

describe('handleMealSelect', () => {
    it('closes every panel through the grouped panelSetters after a successful select', async () => {
        vi.mocked(mealPlanAPI.createMealPlan).mockResolvedValue({} as MealPlan);
        getMealPlansDateBounded.mockResolvedValue([]);
        const panelSetters = {
            setShowMealSelectionPanel: vi.fn(),
            setShowRecipePanel: vi.fn(),
            setShowCreateRecipeModal: vi.fn(),
        };

        await handleMealSelect(
            {
                selectedCell: { date: WEEK_START, mealOfDay: 'dinner' },
                users: [],
                setMealPlans,
                setError,
                dateWeekStartsWith: WEEK_START,
                panelSetters,
            },
            1,
            2,
        );

        expect(mealPlanAPI.createMealPlan).toHaveBeenCalledTimes(1);
        expect(panelSetters.setShowMealSelectionPanel).toHaveBeenCalledWith(false);
        expect(panelSetters.setShowRecipePanel).toHaveBeenCalledWith(false);
        expect(panelSetters.setShowCreateRecipeModal).toHaveBeenCalledWith(false);
    });
});
