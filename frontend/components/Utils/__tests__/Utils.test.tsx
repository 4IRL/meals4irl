import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';

import Utils from '@/components/Utils/_Utils';

// RoomManager fetches on mount and is covered by its own suite.
vi.mock('@/components/Utils/RoomManager', () => ({
    default: () => null,
}));

let fetchUsers: ReturnType<typeof vi.fn>;
let fetchRecipeKinds: ReturnType<typeof vi.fn>;

function utilsElement(fetchers: { fetchUsers: () => void; fetchRecipeKinds: () => void }) {
    return <Utils {...fetchers} users={[]} recipeKinds={[]} />;
}

beforeEach(() => {
    vi.clearAllMocks();
    fetchUsers = vi.fn();
    fetchRecipeKinds = vi.fn();
});

describe('Utils on-load fetching', () => {
    it('loads users and recipe kinds once on mount', () => {
        render(utilsElement({ fetchUsers, fetchRecipeKinds }));

        expect(fetchUsers).toHaveBeenCalledTimes(1);
        expect(fetchRecipeKinds).toHaveBeenCalledTimes(1);
    });

    // The load effect depends on the fetchers, so this holds only while the
    // parent hands down stable identities (see M4I's useCallback wrappers).
    it('does not refetch when a rerender leaves the fetchers unchanged', () => {
        const fetchers = { fetchUsers, fetchRecipeKinds };
        const { rerender } = render(utilsElement(fetchers));

        rerender(utilsElement(fetchers));
        rerender(utilsElement(fetchers));

        expect(fetchUsers).toHaveBeenCalledTimes(1);
        expect(fetchRecipeKinds).toHaveBeenCalledTimes(1);
    });

    it('refetches when it is handed a new fetcher', () => {
        const { rerender } = render(utilsElement({ fetchUsers, fetchRecipeKinds }));

        const replacementFetchUsers = vi.fn();
        rerender(utilsElement({ fetchUsers: replacementFetchUsers, fetchRecipeKinds }));

        expect(replacementFetchUsers).toHaveBeenCalledTimes(1);
        expect(fetchRecipeKinds).toHaveBeenCalledTimes(2);
    });
});
