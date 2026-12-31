import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Meals4IRL from '@/components/M4I';
import { fetchRecipeKinds, fetchUsers } from '@/components/_M4IFunctions/APIFunctions';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import type { PlannerWeek } from '@/hooks/usePlannerWeek';
import { GroceryGenerateResult, IngredientCreate } from '@/types/MealPlanTypes';

vi.mock('@/components/_M4IFunctions/APIFunctions', () => ({
    fetchRecipeKinds: vi.fn(),
    fetchUsers: vi.fn(),
}));

// The default tab mounts the meal planner, which has its own data loading and
// its own suite; the stub captures its generate callback and week, and exposes
// the week's next arrow and offset so the week's lifetime can be checked.
type PlannerStubProps = { onGroceryListGenerated?: (result: GroceryGenerateResult) => void; week: PlannerWeek };
const plannerProps: Partial<PlannerStubProps> = {};
vi.mock('@/components/MealPlanner/_MealPlanner', () => ({
    default: (props: PlannerStubProps) => {
        plannerProps.onGroceryListGenerated = props.onGroceryListGenerated;
        plannerProps.week = props.week;
        return (
            <>
                <button type="button" onClick={props.week.next}>stub next</button>
                <span>{`offset ${props.week.offset}`}</span>
            </>
        );
    },
}));

// getIngredientID is private to M4I and only reaches the app as Pantry's
// checkDBForIngredient prop, so a stub Pantry captures it for the lookup tests.
const pantryProps: { checkDBForIngredient?: (ingredientFormData: IngredientCreate) => Promise<number> } = {};
vi.mock('@/components/Pantry/_Pantry', () => ({
    default: (props: typeof pantryProps) => {
        pantryProps.checkDBForIngredient = props.checkDBForIngredient;
        return null;
    },
}));

// The Groceries tab has its own suite; the stub records that it rendered and
// the props it received.
type GroceriesStubProps = {
    generateResult: GroceryGenerateResult | null;
    onDismissGenerateResult: () => void;
};
let groceriesProps: GroceriesStubProps | undefined;
vi.mock('@/components/Groceries/_Groceries', () => ({
    default: (props: GroceriesStubProps) => {
        groceriesProps = props;
        return <p>Groceries stub</p>;
    },
}));

vi.mock('@/api/ingredientsAPI', () => ({
    ingredientsAPI: { getIngredients: vi.fn() },
}));

beforeEach(() => {
    vi.clearAllMocks();
    pantryProps.checkDBForIngredient = undefined;
    plannerProps.onGroceryListGenerated = undefined;
    plannerProps.week = undefined;
    groceriesProps = undefined;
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

describe('Meals4IRL ingredient lookup (Pantry checkDBForIngredient)', () => {
    function renderPantryLookup() {
        render(<Meals4IRL />);
        fireEvent.click(screen.getByRole('button', { name: /Pantry/i }));
        const lookup = pantryProps.checkDBForIngredient;
        if (!lookup) throw new Error('Pantry did not receive checkDBForIngredient');
        return lookup;
    }

    beforeEach(() => {
        vi.mocked(ingredientsAPI.getIngredients).mockResolvedValue([
            { id: 3, name: 'butter', qualifiers: ['salted'] },
            { id: 4, name: 'butter' },
        ]);
    });

    it('returns the id of the ingredient matching name and qualifiers', async () => {
        const lookup = renderPantryLookup();

        await expect(lookup({ name: 'butter', qualifiers: ['salted'] })).resolves.toBe(3);
        await expect(lookup({ name: 'butter' })).resolves.toBe(4);
        expect(ingredientsAPI.getIngredients).toHaveBeenCalledTimes(2);
    });

    it('returns 0 when no ingredient matches', async () => {
        const lookup = renderPantryLookup();

        await expect(lookup({ name: 'butter', qualifiers: ['unsalted'] })).resolves.toBe(0);
        await expect(lookup({ name: 'margarine' })).resolves.toBe(0);
        vi.mocked(ingredientsAPI.getIngredients).mockResolvedValueOnce([]);
        await expect(lookup({ name: 'butter' })).resolves.toBe(0);
    });

    // A failed fetch must reach the caller (ScanModal names the failing step),
    // not read as "no match", which would create a duplicate ingredient.
    it('propagates a failed ingredients fetch instead of returning 0', async () => {
        const lookup = renderPantryLookup();
        vi.mocked(ingredientsAPI.getIngredients).mockRejectedValueOnce(new Error('network down'));

        await expect(lookup({ name: 'butter' })).rejects.toThrow('network down');
    });
});

describe('Meals4IRL Groceries tab', () => {
    it('renders the Groceries tab when its nav button is clicked', () => {
        render(<Meals4IRL />);
        expect(screen.queryByText('Groceries stub')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Groceries/i }));

        expect(screen.getByText('Groceries stub')).toBeInTheDocument();
        expect(groceriesProps?.generateResult).toBeNull();
    });
});

describe('Meals4IRL generate result', () => {
    const fixture: GroceryGenerateResult = {
        lines: [], lowered: [], removed: [], notNeeded: [], coversFrom: '2026-12-06', coversTo: '2026-12-12',
        manualConflicts: [], unresolved: [], sufficient: true, reset: []
    };
    const fixture2: GroceryGenerateResult = { ...fixture, sufficient: false, reset: [7] };

    const generate = (result: GroceryGenerateResult) => {
        const onGenerated = plannerProps.onGroceryListGenerated;
        if (!onGenerated) throw new Error('MealPlanner did not receive onGroceryListGenerated');
        act(() => onGenerated(result));
    };

    it('switches to the Groceries tab with the result, keeps it across tabs, replaces and dismisses it', () => {
        render(<Meals4IRL />);

        generate(fixture);

        expect(screen.getByText('Groceries stub')).toBeInTheDocument();
        expect(groceriesProps?.generateResult).toBe(fixture);

        // Persistence (DD-27): a round trip through Pantry keeps the result.
        fireEvent.click(screen.getByRole('button', { name: /Pantry/i }));
        expect(screen.queryByText('Groceries stub')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Groceries/i }));
        expect(groceriesProps?.generateResult).toBe(fixture);

        // A second generate from the planner replaces it.
        fireEvent.click(screen.getByRole('button', { name: /Meal/i }));
        generate(fixture2);
        expect(screen.getByText('Groceries stub')).toBeInTheDocument();
        expect(groceriesProps?.generateResult).toBe(fixture2);

        const dismiss = groceriesProps?.onDismissGenerateResult;
        if (!dismiss) throw new Error('Groceries did not receive onDismissGenerateResult');
        act(() => dismiss());
        expect(groceriesProps?.generateResult).toBeNull();
    });
});

describe('Meals4IRL planner week', () => {
    const fixture: GroceryGenerateResult = {
        lines: [], lowered: [], removed: [], notNeeded: [], coversFrom: '2026-12-06', coversTo: '2026-12-12',
        manualConflicts: [], unresolved: [], sufficient: true, reset: []
    };

    // The planner unmounts on every tab switch, so the week lives in M4I.
    it('keeps the selected week across tab switches and the generate jump to Groceries', () => {
        render(<Meals4IRL />);

        fireEvent.click(screen.getByRole('button', { name: 'stub next' }));
        fireEvent.click(screen.getByRole('button', { name: 'stub next' }));
        expect(screen.getByText('offset 2')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Pantry/i }));
        expect(screen.queryByText('offset 2')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Meal/i }));
        expect(screen.getByText('offset 2')).toBeInTheDocument();

        const onGenerated = plannerProps.onGroceryListGenerated;
        if (!onGenerated) throw new Error('MealPlanner did not receive onGroceryListGenerated');
        act(() => onGenerated(fixture));
        expect(screen.getByText('Groceries stub')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Meal/i }));
        expect(screen.getByText('offset 2')).toBeInTheDocument();
        expect(plannerProps.week?.offset).toBe(2);
    });
});
