import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';

import Meals4IRL from '@/components/M4I';
import { fetchRecipeKinds, fetchUsers } from '@/components/_M4IFunctions/APIFunctions';

vi.mock('@/components/_M4IFunctions/APIFunctions', () => ({
    fetchRecipeKinds: vi.fn(),
    fetchUsers: vi.fn(),
}));

// The default tab mounts the meal planner, which has its own data loading and
// its own suite; keep this one about the fetchers M4I itself owns.
vi.mock('@/components/MealPlanner/_MealPlanner', () => ({
    default: () => null,
}));

beforeEach(() => {
    vi.clearAllMocks();
});

describe('Meals4IRL on-load fetching', () => {
    it('loads users and recipe kinds once on mount', () => {
        render(<Meals4IRL />);

        expect(fetchUsers).toHaveBeenCalledTimes(1);
        expect(fetchRecipeKinds).toHaveBeenCalledTimes(1);
    });

    // Regression guard for the useCallback wrappers: the load effect depends on
    // the bound fetchers, so if they were recreated each render every rerender
    // would refetch (and so would Utils, which receives the same functions).
    it('does not refetch across rerenders', () => {
        const { rerender } = render(<Meals4IRL />);

        rerender(<Meals4IRL />);
        rerender(<Meals4IRL />);

        expect(fetchUsers).toHaveBeenCalledTimes(1);
        expect(fetchRecipeKinds).toHaveBeenCalledTimes(1);
    });
});
