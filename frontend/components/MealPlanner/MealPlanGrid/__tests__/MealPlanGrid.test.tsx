import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import MealPlanGrid from '@/components/MealPlanner/MealPlanGrid/_MealPlanGrid';
import type { SlotBox } from '@/lib/mealSlots';
import { MealPlan, Recipe } from '@/types/MealPlanTypes';

// The cell renders a meal's recipe; this suite only cares whether the grid body
// is replaced by the fetch status and what the grid passes each cell, so a marker
// that exposes the `leftover` prop stands in for the real cell.
vi.mock('@/components/MealPlanner/MealPlanGrid/MealPlanCell', () => ({
    default: ({ leftover }: { leftover?: boolean }) => (
        <div data-testid="meal-plan-cell" data-leftover={String(!!leftover)} />
    ),
}));

const WEEK_START = new Date('2026-09-06T00:00:00Z');

let retryFetchMealPlans: Mock<() => void>;

type GridOverrides = Partial<Parameters<typeof MealPlanGrid>[0]>;

function grid(overrides: GridOverrides = {}) {
    return (
        <MealPlanGrid
            getRecipeFromId={() => null}
            getSlotBoxes={() => [{ plan: null }]}
            getRecipeKindColor={() => ''}
            handleCellClick={() => undefined}
            getDayNote={() => null}
            handleDayClick={() => undefined}
            dateWeekStartsWith={WEEK_START}
            mealPlansLoading={false}
            mealPlansError={null}
            retryFetchMealPlans={retryFetchMealPlans}
            {...overrides}
        />
    );
}

function renderGrid(overrides: GridOverrides = {}) {
    return render(grid(overrides));
}

beforeEach(() => {
    vi.clearAllMocks();
    retryFetchMealPlans = vi.fn();
});

describe('MealPlanGrid meal-plan fetch status', () => {
    it('renders the week of cells once the plans have loaded', () => {
        renderGrid();

        expect(screen.getAllByTestId('meal-plan-cell')).toHaveLength(21);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    // Regression: mealPlans still holds the previously-loaded week, so rendering
    // cells after a failed refetch would present the old week's meals as the
    // newly-selected week's.
    it('replaces the cells with an alert when the meal-plan fetch failed', () => {
        renderGrid({ mealPlansError: 'Network request failed' });

        expect(screen.getByRole('alert')).toHaveTextContent('Network request failed');
        expect(screen.queryAllByTestId('meal-plan-cell')).toHaveLength(0);
        expect(screen.queryByText('Monday')).not.toBeInTheDocument();
    });

    it('retries the fetch when the error state\'s retry button is clicked', async () => {
        renderGrid({ mealPlansError: 'Network request failed' });

        await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

        expect(retryFetchMealPlans).toHaveBeenCalledTimes(1);
    });

    it('shows a loading message instead of cells during the initial load', () => {
        renderGrid({ mealPlansLoading: true });

        expect(screen.getByText('Loading meal plans...')).toBeInTheDocument();
        expect(screen.queryAllByTestId('meal-plan-cell')).toHaveLength(0);
    });

    // Locks the branch order: if both flags are ever set at once, the error view
    // (with its Retry) must win over the loading placeholder.
    it('shows the error view rather than the loading message when both are set', () => {
        renderGrid({ mealPlansError: 'Network request failed', mealPlansLoading: true });

        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(screen.queryByText('Loading meal plans...')).not.toBeInTheDocument();
    });
});

describe('MealPlanGrid leftover threading', () => {
    const RECIPE = { id: 3, title: 'Baked Cod', recipe_kind_id: 1, abbreviation: 'BC' } as Recipe;
    const LEFTOVER_LUNCH = {
        id: 1, date: '2026-09-10', mealOfDay: 'Lunch', recipe_id: 3, user_id: 1, leftover: true,
    } as unknown as MealPlan;
    const FRESH_DINNER = {
        id: 2, date: '2026-09-10', mealOfDay: 'Dinner', recipe_id: 3, user_id: 1, leftover: false,
    } as unknown as MealPlan;

    // The fresh Dinner makes a `leftover={!!mealPlan}` mistake fail as well.
    it('passes leftover only to the cell whose meal plan is a leftover', () => {
        const getSlotBoxes = (day: Date, mealOfDay: string): SlotBox[] => {
            const plans: Record<string, MealPlan> = { Lunch: LEFTOVER_LUNCH, Dinner: FRESH_DINNER };
            return [{ plan: (day.getDay() === 4 && plans[mealOfDay]) || null }];
        };

        renderGrid({ getSlotBoxes, getRecipeFromId: () => RECIPE });

        const leftoverCells = screen
            .getAllByTestId('meal-plan-cell')
            .filter((cell) => cell.dataset.leftover === 'true');
        expect(leftoverCells).toHaveLength(1);
    });
});

describe('MealPlanGrid day labels', () => {
    // Local midnight, as usePlannerWeek's startOfWeek produces; the file's
    // WEEK_START is UTC midnight, which is the Saturday before in a US zone.
    it('shows each day\'s date under its weekday and follows the selected week', () => {
        const { rerender } = renderGrid({ dateWeekStartsWith: new Date(2026, 8, 6) });

        expect(screen.getByText('Sunday').parentElement?.nextElementSibling).toHaveTextContent('9/6');
        expect(screen.getByText('Saturday').parentElement?.nextElementSibling).toHaveTextContent('9/12');

        rerender(grid({ dateWeekStartsWith: new Date(2026, 8, 13) }));

        expect(screen.getByText('Sunday').parentElement?.nextElementSibling).toHaveTextContent('9/13');
        expect(screen.getByText('Saturday').parentElement?.nextElementSibling).toHaveTextContent('9/19');
        expect(screen.queryByText('9/6')).not.toBeInTheDocument();
    });
});
