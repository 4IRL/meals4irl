import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import type { Dispatch, SetStateAction } from 'react';
import { renderHook } from '@testing-library/react';

import type { MealPlan, Recipe } from '@/types/MealPlanTypes';
import { useApplyHooks } from '@/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions';
import { fetchMealPlans, fetchRecipes } from '@/components/MealPlanner/_MealPlannerFunctions/APIFunctions';
import type { PanelSetters } from '@/components/MealPlanner/_MealPlannerFunctions/UIFunctions';

// Mock the fetchers so the effects are observable without touching the network.
vi.mock('@/components/MealPlanner/_MealPlannerFunctions/APIFunctions', () => ({
    fetchRecipes: vi.fn(),
    fetchMealPlans: vi.fn(),
}));

const WEEK_ONE = new Date('2026-09-07T00:00:00Z');
const WEEK_TWO = new Date('2026-09-14T00:00:00Z');

// Setters must keep stable identities across rerenders, or the listener effects
// would tear down and re-subscribe on every render for the wrong reason.
function makeProps(dateWeekStartsWith: Date) {
    return {
        setCellClickBool: setCellClickBool,
        showRecipePanel: false,
        showMealSelectionPanel: false,
        showCreateRecipeModal: false,
        setRecipes: setRecipes,
        setRecipesError: setRecipesError,
        setMealPlans: setMealPlans,
        setMealPlansLoading: setMealPlansLoading,
        setMealPlansError: setMealPlansError,
        dateWeekStartsWith,
        panelSetters: panelSetters,
    };
}

let setCellClickBool: Mock<Dispatch<SetStateAction<boolean>>>;
let setRecipes: Mock<Dispatch<SetStateAction<Recipe[]>>>;
let setRecipesError: Mock<Dispatch<SetStateAction<string | null>>>;
let setMealPlans: Mock<Dispatch<SetStateAction<MealPlan[]>>>;
let setMealPlansLoading: Mock<Dispatch<SetStateAction<boolean>>>;
let setMealPlansError: Mock<Dispatch<SetStateAction<string | null>>>;
let setShowMealSelectionPanel: Mock<Dispatch<SetStateAction<boolean>>>;
let setShowRecipePanel: Mock<Dispatch<SetStateAction<boolean>>>;
let setShowCreateRecipeModal: Mock<Dispatch<SetStateAction<boolean>>>;
let panelSetters: PanelSetters;

beforeEach(() => {
    vi.clearAllMocks();
    setCellClickBool = vi.fn();
    setRecipes = vi.fn();
    setRecipesError = vi.fn();
    setMealPlans = vi.fn();
    setMealPlansLoading = vi.fn();
    setMealPlansError = vi.fn();
    setShowMealSelectionPanel = vi.fn();
    setShowRecipePanel = vi.fn();
    setShowCreateRecipeModal = vi.fn();
    panelSetters = { setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal };
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('useApplyHooks data loading', () => {
    it('fetches meal plans for the initial week on mount', () => {
        renderHook((props) => useApplyHooks(props), { initialProps: makeProps(WEEK_ONE) });

        expect(fetchMealPlans).toHaveBeenCalledTimes(1);
        expect(fetchMealPlans).toHaveBeenCalledWith(
            expect.objectContaining({ dateWeekStartsWith: WEEK_ONE }),
        );
    });

    // Regression: meal plans are date-bounded, but the fetch used to sit in a
    // mount-only effect, so paging the week left the grid on the first week's plans.
    it('refetches meal plans when the displayed week changes', () => {
        const { rerender } = renderHook((props) => useApplyHooks(props), {
            initialProps: makeProps(WEEK_ONE),
        });

        rerender(makeProps(WEEK_TWO));

        expect(fetchMealPlans).toHaveBeenCalledTimes(2);
        expect(fetchMealPlans).toHaveBeenLastCalledWith(
            expect.objectContaining({ dateWeekStartsWith: WEEK_TWO }),
        );
    });

    it('does not refetch recipes when the week changes, since they are not date-bounded', () => {
        const { rerender } = renderHook((props) => useApplyHooks(props), {
            initialProps: makeProps(WEEK_ONE),
        });

        rerender(makeProps(WEEK_TWO));

        expect(fetchRecipes).toHaveBeenCalledTimes(1);
    });

    it('does not refetch meal plans when a rerender leaves the week unchanged', () => {
        const { rerender } = renderHook((props) => useApplyHooks(props), {
            initialProps: makeProps(WEEK_ONE),
        });

        rerender(makeProps(WEEK_ONE));

        expect(fetchMealPlans).toHaveBeenCalledTimes(1);
    });

    // Regression: without these setters fetchMealPlans reports failures only to
    // console.error, so a failed week-change refetch would silently leave the
    // previous week's plans rendered under the new week's dates.
    it('gives fetchMealPlans the setters it needs to report loading and failure', () => {
        renderHook((props) => useApplyHooks(props), { initialProps: makeProps(WEEK_ONE) });

        expect(fetchMealPlans).toHaveBeenCalledWith(
            expect.objectContaining({
                setLoading: setMealPlansLoading,
                setError: setMealPlansError,
            }),
        );
    });

    // Regression: the on-mount recipe load used to pass only setRecipes, so a
    // failed load left empty cells and an empty selection list with no message.
    it('gives fetchRecipes the setter it needs to report failure', () => {
        renderHook((props) => useApplyHooks(props), { initialProps: makeProps(WEEK_ONE) });

        expect(fetchRecipes).toHaveBeenCalledWith(
            expect.objectContaining({ setError: setRecipesError }),
        );
    });
});

describe('useApplyHooks panel listeners', () => {
    it('closes every panel through the grouped panelSetters on Escape', () => {
        renderHook((props) => useApplyHooks(props), { initialProps: makeProps(WEEK_ONE) });

        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

        expect(setShowMealSelectionPanel).toHaveBeenCalledWith(false);
        expect(setShowRecipePanel).toHaveBeenCalledWith(false);
        expect(setShowCreateRecipeModal).toHaveBeenCalledWith(false);
    });

    // The listener effects depend on the panelSetters object, so a stable
    // (memoised) object must not re-subscribe them on an unrelated rerender.
    it('does not re-subscribe the window listeners when panelSetters keeps its identity', () => {
        const addListenerSpy = vi.spyOn(window, 'addEventListener');
        const { rerender } = renderHook((props) => useApplyHooks(props), {
            initialProps: makeProps(WEEK_ONE),
        });
        const subscriptionsAfterMount = addListenerSpy.mock.calls.length;

        rerender(makeProps(WEEK_TWO));

        expect(addListenerSpy.mock.calls.length).toBe(subscriptionsAfterMount);
    });

    // Counter-case: the effects key on the object's identity, which is why the
    // caller (_MealPlanner.tsx) must memoise panelSetters.
    it('re-subscribes the window listeners when panelSetters gets a new identity', () => {
        const addListenerSpy = vi.spyOn(window, 'addEventListener');
        const { rerender } = renderHook((props) => useApplyHooks(props), {
            initialProps: makeProps(WEEK_ONE),
        });
        const subscriptionsAfterMount = addListenerSpy.mock.calls.length;

        rerender({ ...makeProps(WEEK_ONE), panelSetters: { ...panelSetters } });

        expect(addListenerSpy.mock.calls.length).toBe(subscriptionsAfterMount + 2);
    });
});
