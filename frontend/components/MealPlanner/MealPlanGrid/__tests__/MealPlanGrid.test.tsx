import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import MealPlanGrid from '@/components/MealPlanner/MealPlanGrid/_MealPlanGrid';

// The cell renders a meal's recipe; this suite only cares whether the grid body
// is replaced by the fetch status, so a marker stands in for the real cell.
vi.mock('@/components/MealPlanner/MealPlanGrid/MealPlanCell', () => ({
    default: () => <div data-testid="meal-plan-cell" />,
}));

const WEEK_START = new Date('2026-09-06T00:00:00Z');

let retryFetchMealPlans: Mock<() => void>;

function renderGrid(overrides: Partial<Parameters<typeof MealPlanGrid>[0]> = {}) {
    return render(
        <MealPlanGrid
            getRecipeFromId={() => null}
            getMealPlan={() => null}
            getRecipeKindColor={() => ''}
            handleCellClick={() => undefined}
            dateWeekStartsWith={WEEK_START}
            mealPlansLoading={false}
            mealPlansError={null}
            retryFetchMealPlans={retryFetchMealPlans}
            {...overrides}
        />,
    );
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
