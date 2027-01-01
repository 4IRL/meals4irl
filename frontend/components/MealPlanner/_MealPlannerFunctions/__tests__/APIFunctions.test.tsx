import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import type { Dispatch, SetStateAction } from 'react';
import dayjs from 'dayjs';

import type { MealPlan, Recipe, User } from '@/types/MealPlanTypes';
import {
    addLeftoverLunches,
    fetchMealPlans,
    fetchRecipes,
    handleMealSelect,
    LEFTOVER_LUNCH_FAILURE_MESSAGE,
} from '@/components/MealPlanner/_MealPlannerFunctions/APIFunctions';
import type { LeftoverOffer } from '@/components/MealPlanner/_MealPlannerFunctions/APIFunctions';
import { mealPlanAPI } from '@/api/mealPlanAPI';
import { recipesAPI } from '@/api/recipesAPI';
import { slotOfCreates } from '@/test-utils/fakeMealPlans';

vi.mock('@/api/mealPlanAPI', () => ({
    // Every slot here starts empty; slotWrites.test.ts covers filled ones.
    mealPlanAPI: { getMealPlansDateBounded: vi.fn(), createMealPlan: vi.fn(), getSlotMealPlans: vi.fn() },
}));
vi.mock('@/api/recipesAPI', () => ({
    recipesAPI: { getRecipes: vi.fn() },
}));

const WEEK_START = new Date('2026-09-06T00:00:00Z');
const getMealPlansDateBounded = vi.mocked(mealPlanAPI.getMealPlansDateBounded);
const getRecipes = vi.mocked(recipesAPI.getRecipes);
const createMealPlan = vi.mocked(mealPlanAPI.createMealPlan);

let setMealPlans: Mock<Dispatch<SetStateAction<MealPlan[]>>>;
let setRecipes: Mock<Dispatch<SetStateAction<Recipe[]>>>;
let setLoading: Mock<Dispatch<SetStateAction<boolean>>>;
let setError: Mock<Dispatch<SetStateAction<string | null>>>;
let setSlotError: Mock<Dispatch<SetStateAction<string | null>>>;
let setLeftoverError: Mock<Dispatch<SetStateAction<string | null>>>;
let setLeftoverOffer: Mock<Dispatch<SetStateAction<LeftoverOffer | null>>>;
let reloadMealPlans: Mock<() => Promise<unknown>>;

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
    setSlotError = vi.fn();
    setLeftoverError = vi.fn();
    setLeftoverOffer = vi.fn();
    reloadMealPlans = vi.fn().mockResolvedValue(undefined);
    vi.mocked(mealPlanAPI.getSlotMealPlans).mockImplementation(slotOfCreates(() => createMealPlan.mock.calls.map(([plan]) => plan)));
    // The failure paths log deliberately; keep the suite output readable.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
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

// The planner's loader passes isLatest so a response for a week the user has
// already left never overwrites the newer one.
describe('fetchMealPlans isLatest guard', () => {
    it('writes neither the plans nor loading=false when it is no longer the latest at resolve time', async () => {
        getMealPlansDateBounded.mockResolvedValue([]);

        await fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith: WEEK_START, isLatest: () => false });

        expect(setMealPlans).not.toHaveBeenCalled();
        expect(setLoading).not.toHaveBeenCalledWith(false);
    });

    it('does not report the failure when it is no longer the latest at reject time', async () => {
        getMealPlansDateBounded.mockRejectedValue(new Error('Network request failed'));

        await fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith: WEEK_START, isLatest: () => false });

        expect(setError).not.toHaveBeenCalledWith('Network request failed');
        expect(setLoading).not.toHaveBeenCalledWith(false);
    });

    it('writes as usual while it is still the latest', async () => {
        getMealPlansDateBounded.mockResolvedValue([]);

        await fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith: WEEK_START, isLatest: () => true });

        expect(setMealPlans).toHaveBeenCalledWith([]);
        expect(setLoading.mock.calls).toEqual([[true], [false]]);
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
            closeRecipeEditor: vi.fn(),
        };

        await handleMealSelect(
            {
                selectedCell: { date: WEEK_START, mealOfDay: 'dinner', user_id: 2 },
                users: [{ id: 2, name: 'Sam' }],
                reloadMealPlans,
                isWeekCurrent: () => true,
                isCellCurrent: () => true,
                shownRows: [],
                recipes: [],
                setSlotError,
                setLeftoverError,
                setLeftoverOffer,
                panelSetters,
            },
            1,
        );

        expect(mealPlanAPI.createMealPlan).toHaveBeenCalledTimes(1);
        expect(panelSetters.setShowMealSelectionPanel).toHaveBeenCalledWith(false);
        expect(panelSetters.setShowRecipePanel).toHaveBeenCalledWith(false);
        expect(panelSetters.closeRecipeEditor).toHaveBeenCalled();
    });

    it('creates one meal plan per user when no user_id is given, then refetches', async () => {
        vi.mocked(mealPlanAPI.createMealPlan).mockResolvedValue({} as MealPlan);
        getMealPlansDateBounded.mockResolvedValue([]);
        const users = [{ id: 7 }, { id: 9 }] as User[];

        await handleMealSelect(
            {
                selectedCell: { date: WEEK_START, mealOfDay: 'dinner' },
                users,
                reloadMealPlans,
                isWeekCurrent: () => true,
                isCellCurrent: () => true,
                shownRows: [],
                recipes: [],
                setSlotError,
                setLeftoverError,
                setLeftoverOffer,
                panelSetters: {
                    setShowMealSelectionPanel: vi.fn(),
                    setShowRecipePanel: vi.fn(),
                    closeRecipeEditor: vi.fn(),
                },
            },
            1,
        );

        expect(vi.mocked(mealPlanAPI.createMealPlan).mock.calls.map(([plan]) => plan.user_id)).toEqual([7, 9]);
        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        expect(console.error).not.toHaveBeenCalled();
    });
});

describe('handleMealSelect leftover offer', () => {
    const users = [{ id: 7, name: 'Sam' }, { id: 9, name: 'Alex' }] as User[];
    // Tuesday dinner; the leftover lunch lands on Thursday 2026-09-10.
    const tuesdayDinner = { date: new Date(2026, 8, 8, 12), mealOfDay: 'Dinner' };
    let panelSetters: {
        setShowMealSelectionPanel: Mock;
        setShowRecipePanel: Mock;
        closeRecipeEditor: Mock;
    };
    // False once the planner has moved to another week since the tap (DD-26).
    let weekCurrent = true;
    // False once another cell has been opened since the tap (F36).
    let cellCurrent = true;

    function wireRow(id: number, user_id: number, overrides: Partial<{ date: string; mealOfDay: string }> = {}): MealPlan {
        return { id, date: '2026-09-10', mealOfDay: 'Lunch', user_id, recipe_id: 3, leftover: false, ...overrides } as unknown as MealPlan;
    }

    function selectMeal(selectedCell: { date: Date; mealOfDay: string } = tuesdayDinner, user_id?: number) {
        return handleMealSelect(
            { selectedCell: { ...selectedCell, user_id }, shownRows: [], users, recipes: [], reloadMealPlans, isWeekCurrent: () => weekCurrent, isCellCurrent: () => cellCurrent, setSlotError, setLeftoverError, setLeftoverOffer, panelSetters },
            4,
        );
    }

    // The offer handed to the planner (the last non-null setLeftoverOffer call).
    function offered(): LeftoverOffer | undefined {
        const offers = setLeftoverOffer.mock.calls.map(([offer]) => offer).filter((offer): offer is LeftoverOffer => offer !== null);
        return offers[offers.length - 1];
    }

    function leftoverCreates() {
        return createMealPlan.mock.calls.map(([plan]) => plan).filter((plan) => plan.leftover === true);
    }

    beforeEach(() => {
        weekCurrent = true;
        cellCurrent = true;
        createMealPlan.mockResolvedValue({} as MealPlan);
        panelSetters = {
            setShowMealSelectionPanel: vi.fn(),
            setShowRecipePanel: vi.fn(),
            closeRecipeEditor: vi.fn(),
        };
    });

    it('offers the lunch two days later to every user on a broadcast dinner, after the refetch, without writing it', async () => {
        getMealPlansDateBounded.mockResolvedValueOnce([]).mockResolvedValue([]);

        await selectMeal();

        expect(getMealPlansDateBounded.mock.calls[0][0].toLocaleDateString('en-CA')).toBe('2026-09-10');
        const offer = offered();
        expect(offer).toBeDefined();
        expect(dayjs(offer!.date).format('YYYY-MM-DD')).toBe('2026-09-10');
        expect(offer!.recipe_id).toBe(4);
        expect(offer!.toFill).toEqual([{ id: 7, name: 'Sam' }, { id: 9, name: 'Alex' }]);
        expect(offer!.skipped).toEqual([]);
        // Only the dinners are written; the lunches wait for the dialog.
        expect(createMealPlan).toHaveBeenCalledTimes(2);
        expect(leftoverCreates()).toHaveLength(0);
        expect(getMealPlansDateBounded).toHaveBeenCalledTimes(1);
        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        const refetchOrder = reloadMealPlans.mock.invocationCallOrder[0];
        const offerOrder = setLeftoverOffer.mock.invocationCallOrder[setLeftoverOffer.mock.calls.length - 1];
        expect(offerOrder).toBeGreaterThan(refetchOrder);
        expect(panelSetters.setShowMealSelectionPanel).toHaveBeenCalledWith(false);
        expect(setLeftoverError).not.toHaveBeenCalledWith(LEFTOVER_LUNCH_FAILURE_MESSAGE);
    });

    it('offers only the users whose lunch is empty and lists the rest as skipped', async () => {
        getMealPlansDateBounded.mockResolvedValueOnce([wireRow(1, 9)]).mockResolvedValue([]);

        await selectMeal();

        expect(offered()!.toFill).toEqual([{ id: 7, name: 'Sam' }]);
        expect(offered()!.skipped).toEqual([{ id: 9, name: 'Alex' }]);
    });

    it('makes no offer when every user already has that lunch', async () => {
        getMealPlansDateBounded.mockResolvedValueOnce([wireRow(1, 7), wireRow(2, 9)]).mockResolvedValue([]);

        await selectMeal();

        expect(getMealPlansDateBounded).toHaveBeenCalledTimes(1);
        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        expect(offered()).toBeUndefined();
        expect(leftoverCreates()).toHaveLength(0);
    });

    it('offers only the dinner user on a single-user pick', async () => {
        getMealPlansDateBounded.mockResolvedValueOnce([]).mockResolvedValue([]);

        await selectMeal(tuesdayDinner, 9);

        expect(offered()!.toFill).toEqual([{ id: 9, name: 'Alex' }]);
        expect(offered()!.skipped).toEqual([]);
    });

    it('looks up the target lunch in the following week for a Friday dinner', async () => {
        getMealPlansDateBounded.mockResolvedValueOnce([]).mockResolvedValue([]);

        await selectMeal({ date: new Date(2026, 8, 11, 12), mealOfDay: 'Dinner' });

        expect(getMealPlansDateBounded.mock.calls[0][0].toLocaleDateString('en-CA')).toBe('2026-09-13');
    });

    it('clears the previous notice and any stale offer before the pick saves anything', async () => {
        getMealPlansDateBounded.mockResolvedValue([]);

        await selectMeal({ date: new Date(2026, 8, 8, 12), mealOfDay: 'Lunch' });

        expect(setLeftoverError.mock.calls).toEqual([[null]]);
        expect(setLeftoverOffer.mock.calls).toEqual([[null]]);
        const firstCreate = createMealPlan.mock.invocationCallOrder[0];
        expect(setLeftoverError.mock.invocationCallOrder[0]).toBeLessThan(firstCreate);
        expect(setLeftoverOffer.mock.invocationCallOrder[0]).toBeLessThan(firstCreate);
    });

    it('makes no offer for a non-dinner pick', async () => {
        getMealPlansDateBounded.mockResolvedValue([]);

        await selectMeal({ date: new Date(2026, 8, 8, 12), mealOfDay: 'Lunch' });

        expect(getMealPlansDateBounded).not.toHaveBeenCalled();
        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        expect(offered()).toBeUndefined();
    });

    it('still refetches and closes, then shows the notice and no offer, when the target-day lookup fails', async () => {
        const failure = new Error('lookup down');
        getMealPlansDateBounded.mockRejectedValueOnce(failure).mockResolvedValue([]);

        await selectMeal();

        expect(createMealPlan).toHaveBeenCalledTimes(2);
        expect(leftoverCreates()).toHaveLength(0);
        expect(offered()).toBeUndefined();
        expect(console.error).toHaveBeenCalledWith('Error adding leftover lunch:', failure);
        expect(getMealPlansDateBounded).toHaveBeenCalledTimes(1);
        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        expect(panelSetters.setShowMealSelectionPanel).toHaveBeenCalledWith(false);
        // Cleared as the pick starts and set only after the refetch.
        expect(setLeftoverError.mock.calls).toEqual([[null], [LEFTOVER_LUNCH_FAILURE_MESSAGE]]);
        expect(setLeftoverError.mock.invocationCallOrder[1]).toBeGreaterThan(reloadMealPlans.mock.invocationCallOrder[0]);
    });

    // DD-26: the user moved to another week while the pick saved.
    it('still reloads but makes no offer and closes no panel when the week changed during the pick', async () => {
        getMealPlansDateBounded.mockResolvedValue([]);
        weekCurrent = false;

        await selectMeal();

        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        expect(offered()).toBeUndefined();
        expect(panelSetters.setShowMealSelectionPanel).not.toHaveBeenCalled();
        expect(panelSetters.setShowRecipePanel).not.toHaveBeenCalled();
        expect(panelSetters.closeRecipeEditor).not.toHaveBeenCalled();
    });

    it('still offers the lunch but closes no panel when another cell was opened during the pick', async () => {
        getMealPlansDateBounded.mockResolvedValue([]);
        cellCurrent = false;

        await selectMeal();

        expect(offered()).toBeDefined();
        expect(panelSetters.setShowMealSelectionPanel).not.toHaveBeenCalled();
    });

    it('shows a warning and makes no offer when another device cleared the dinner at the same moment', async () => {
        vi.mocked(mealPlanAPI.getSlotMealPlans).mockResolvedValue([]);

        await selectMeal();

        expect(setSlotError).toHaveBeenLastCalledWith(expect.stringContaining('It is now empty.'));
        expect(offered()).toBeUndefined();
    });

    it('shows why a pick failed after the reload, keeps the panel open and makes no offer', async () => {
        createMealPlan.mockRejectedValue(new Error('boom'));
        vi.mocked(mealPlanAPI.getSlotMealPlans).mockResolvedValue([]);

        await selectMeal();

        expect(setSlotError.mock.calls).toEqual([[null], ["Couldn't save the meal. Tue 9/8 Dinner is still empty."]]);
        expect(setSlotError.mock.invocationCallOrder[1]).toBeGreaterThan(reloadMealPlans.mock.invocationCallOrder[0]);
        expect(panelSetters.setShowMealSelectionPanel).not.toHaveBeenCalled();
        expect(offered()).toBeUndefined();
    });

    it('still shows a real leftover failure but closes no panel when the week changed during the pick', async () => {
        getMealPlansDateBounded.mockRejectedValueOnce(new Error('lookup down'));
        weekCurrent = false;

        await selectMeal();

        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        expect(setLeftoverError).toHaveBeenCalledWith(LEFTOVER_LUNCH_FAILURE_MESSAGE);
        expect(panelSetters.setShowMealSelectionPanel).not.toHaveBeenCalled();
    });

    it('ignores a dinner on the target date and a lunch on another date', async () => {
        getMealPlansDateBounded
            .mockResolvedValueOnce([
                wireRow(1, 7, { mealOfDay: 'Dinner' }),
                wireRow(2, 9, { date: '2026-09-11' }),
            ])
            .mockResolvedValue([]);

        await selectMeal();

        expect(offered()!.toFill.map((user) => user.id)).toEqual([7, 9]);
        expect(offered()!.skipped).toEqual([]);
    });
});

describe('addLeftoverLunches', () => {
    const offer: LeftoverOffer = {
        date: new Date(2026, 8, 10, 12),
        recipe_id: 4,
        toFill: [{ id: 7, name: 'Sam' }, { id: 9, name: 'Alex' }],
        skipped: [],
    };

    function confirm(userIds: number[]) {
        return addLeftoverLunches({ offer, userIds, setLeftoverOffer, setLeftoverError, reloadMealPlans });
    }

    beforeEach(() => {
        createMealPlan.mockResolvedValue({} as MealPlan);
        getMealPlansDateBounded.mockResolvedValue([]);
    });

    it('creates a leftover lunch for each given user, closes the offer, and refetches', async () => {
        await confirm([7, 9]);

        expect(createMealPlan.mock.calls.map(([plan]) => ({ mealOfDay: plan.mealOfDay, recipe_id: plan.recipe_id, leftover: plan.leftover, user_id: plan.user_id })))
            .toEqual([
                { mealOfDay: 'Lunch', recipe_id: 4, leftover: true, user_id: 7 },
                { mealOfDay: 'Lunch', recipe_id: 4, leftover: true, user_id: 9 },
            ]);
        expect(createMealPlan.mock.calls.map(([plan]) => dayjs(plan.date).format('YYYY-MM-DD'))).toEqual(['2026-09-10', '2026-09-10']);
        expect(setLeftoverOffer).toHaveBeenCalledWith(null);
        expect(getMealPlansDateBounded).not.toHaveBeenCalled();
        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        expect(setLeftoverError).not.toHaveBeenCalled();
    });

    it('creates lunches only for the users passed in', async () => {
        await confirm([9]);

        expect(createMealPlan.mock.calls.map(([plan]) => plan.user_id)).toEqual([9]);
    });

    it('waits for every POST, logs each failure, then shows the notice after the refetch', async () => {
        const failure = new Error('boom');
        createMealPlan.mockRejectedValueOnce(failure).mockResolvedValueOnce({} as MealPlan);

        await confirm([7, 9]);

        expect(createMealPlan).toHaveBeenCalledTimes(2);
        expect(console.error).toHaveBeenCalledWith('Error adding leftover lunch for user 7 on 2026-09-10:', failure);
        expect(setLeftoverOffer).toHaveBeenCalledWith(null);
        expect(getMealPlansDateBounded).not.toHaveBeenCalled();
        expect(reloadMealPlans).toHaveBeenCalledTimes(1);
        expect(setLeftoverError.mock.calls).toEqual([[LEFTOVER_LUNCH_FAILURE_MESSAGE]]);
        expect(setLeftoverError.mock.invocationCallOrder[0]).toBeGreaterThan(reloadMealPlans.mock.invocationCallOrder[0]);
    });
});

// BaseAPI.request already logs non-404 failures in every build and both fetchers
// surface the message through setError, so their own log is DEV-only.
describe.each([
    { name: 'fetchRecipes', reject: (err: Error) => getRecipes.mockRejectedValue(err), call: callFetchRecipes, label: 'Load recipes error:' },
    { name: 'fetchMealPlans', reject: (err: Error) => getMealPlansDateBounded.mockRejectedValue(err), call: callFetchMealPlans, label: 'Load meal plan error:' },
])('$name failure logging', ({ reject, call, label }) => {
    it('logs the failure under DEV', async () => {
        vi.stubEnv('DEV', true);
        const failure = new Error('Network request failed');
        reject(failure);

        await call();

        expect(console.error).toHaveBeenCalledTimes(1);
        expect(console.error).toHaveBeenCalledWith(label, failure);
    });

    it('does not log the failure outside DEV but still surfaces it', async () => {
        vi.stubEnv('DEV', false);
        reject(new Error('Network request failed'));

        await call();

        expect(setError).toHaveBeenCalledWith('Network request failed');
        expect(console.error).not.toHaveBeenCalled();
    });
});

describe('handleMealSelect failure logging', () => {
    // Not DEV-gated: the catch also sees failures BaseAPI never logs.
    it('logs a failed create outside DEV', async () => {
        vi.stubEnv('DEV', false);
        const failure = new Error('boom');
        vi.mocked(mealPlanAPI.createMealPlan).mockRejectedValue(failure);

        await handleMealSelect(
            {
                selectedCell: { date: WEEK_START, mealOfDay: 'dinner', user_id: 2 },
                users: [{ id: 2, name: 'Sam' }],
                reloadMealPlans,
                isWeekCurrent: () => true,
                isCellCurrent: () => true,
                shownRows: [],
                recipes: [],
                setSlotError,
                setLeftoverError,
                setLeftoverOffer,
                panelSetters: {
                    setShowMealSelectionPanel: vi.fn(),
                    setShowRecipePanel: vi.fn(),
                    closeRecipeEditor: vi.fn(),
                },
            },
            1,
        );

        expect(console.error).toHaveBeenCalledWith('Error handling meal plan item:', failure);
    });
});
