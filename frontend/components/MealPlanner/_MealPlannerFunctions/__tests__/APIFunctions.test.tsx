import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { fetchMealPlans } from '@/components/MealPlanner/_MealPlannerFunctions/APIFunctions';
import { mealPlanAPI } from '@/api/mealPlanAPI';

vi.mock('@/api/mealPlanAPI', () => ({
    mealPlanAPI: { getMealPlansDateBounded: vi.fn() },
}));

const WEEK_START = new Date('2026-09-06T00:00:00Z');
const getMealPlansDateBounded = vi.mocked(mealPlanAPI.getMealPlansDateBounded);

let setMealPlans: ReturnType<typeof vi.fn>;
let setLoading: ReturnType<typeof vi.fn>;
let setError: ReturnType<typeof vi.fn>;

function callFetch() {
    return fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith: WEEK_START });
}

beforeEach(() => {
    vi.clearAllMocks();
    setMealPlans = vi.fn();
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

        await callFetch();

        expect(setLoading.mock.calls).toEqual([[true], [false]]);
    });

    it('surfaces the failure message and stops loading when the request rejects', async () => {
        getMealPlansDateBounded.mockRejectedValue(new Error('Network request failed'));

        await callFetch();

        expect(setError).toHaveBeenCalledWith('Network request failed');
        expect(setMealPlans).not.toHaveBeenCalled();
        expect(setLoading).toHaveBeenLastCalledWith(false);
    });

    it('falls back to a generic message when the rejection is not an Error', async () => {
        getMealPlansDateBounded.mockRejectedValue('socket hang up');

        await callFetch();

        expect(setError).toHaveBeenCalledWith('Failed to load meal plan');
    });

    // Regression: setError is sticky unless a success clears it, which would leave
    // the grid showing an error for a week that has since loaded fine.
    it('clears a previous error once a later fetch succeeds', async () => {
        getMealPlansDateBounded.mockRejectedValueOnce(new Error('Network request failed'));
        await callFetch();
        expect(setError).toHaveBeenLastCalledWith('Network request failed');

        getMealPlansDateBounded.mockResolvedValueOnce([]);
        await callFetch();

        expect(setError).toHaveBeenLastCalledWith(null);
    });
});
