import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import type { Mock } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import Utils from '@/components/Utils/_Utils';
import { recipeKindsAPI } from '@/api/recipeKindsAPI';
import { usersAPI } from '@/api/usersAPI';
import { SWIPE_STYLE_KEY } from '@/hooks/useSwipeStyle';
import { stubPointer } from '@/test-utils/pointer';

vi.mock('@/api/usersAPI', () => ({ usersAPI: { updateUser: vi.fn(), deleteUser: vi.fn() } }));
vi.mock('@/api/recipeKindsAPI', () => ({
    recipeKindsAPI: { updateRecipeKind: vi.fn(), deleteRecipeKind: vi.fn() },
}));

// RoomManager fetches on mount and is covered by its own suite.
vi.mock('@/components/Utils/RoomManager', () => ({
    default: () => null,
}));

// StoreManager fetches on mount and is covered by its own suite; the marker
// lets a test assert that Utils mounts it.
vi.mock('@/components/Utils/StoreManager', () => ({
    default: () => <div data-testid="store-manager" />,
}));

let fetchUsers: Mock<() => void>;
let fetchRecipeKinds: Mock<() => void>;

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

        const replacementFetchUsers = vi.fn<() => void>();
        rerender(utilsElement({ fetchUsers: replacementFetchUsers, fetchRecipeKinds }));

        expect(replacementFetchUsers).toHaveBeenCalledTimes(1);
        expect(fetchRecipeKinds).toHaveBeenCalledTimes(2);
    });
});

describe('Utils sections', () => {
    it('mounts the store manager', () => {
        render(utilsElement({ fetchUsers, fetchRecipeKinds }));

        expect(screen.getByTestId('store-manager')).toBeInTheDocument();
    });
});

describe('Users and Meal Kinds rows', () => {
    const emily = { id: 1, name: 'Emily' };
    const rehan = { id: 2, name: 'Rehan' };
    const dairy = { id: 5, name: 'Dairy', color: '#3b82f6' };

    function renderRows(users = [emily, rehan]) {
        render(
            <Utils fetchUsers={fetchUsers} fetchRecipeKinds={fetchRecipeKinds} users={users} recipeKinds={[dairy]} />
        );
        fetchUsers.mockClear();
        fetchRecipeKinds.mockClear();
    }

    beforeEach(() => stubPointer('touch'));
    afterEach(() => {
        vi.unstubAllGlobals();
        localStorage.clear();
    });

    it('has no Actions header', () => {
        renderRows();
        expect(screen.queryByText('Actions')).not.toBeInTheDocument();
    });

    it('renames a user, then refetches', async () => {
        renderRows();
        fireEvent.click(screen.getByRole('button', { name: 'Edit Emily' }));
        fireEvent.change(screen.getByLabelText('Name of Emily'), { target: { value: ' Em ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save user' }));

        await waitFor(() => expect(fetchUsers).toHaveBeenCalledTimes(1));
        expect(usersAPI.updateUser).toHaveBeenCalledWith(1, { name: 'Em' });
        expect(screen.queryByLabelText('Name of Emily')).not.toBeInTheDocument();
    });

    it('deletes a user only after the inline confirm, and shows a refusal', async () => {
        vi.mocked(usersAPI.deleteUser).mockRejectedValueOnce(new Error('User is referenced by another resource.'));
        renderRows();
        fireEvent.click(screen.getByRole('button', { name: 'Delete Rehan' }));
        expect(usersAPI.deleteUser).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('User is referenced by another resource.');
        expect(usersAPI.deleteUser).toHaveBeenCalledWith(2);
        expect(fetchUsers).not.toHaveBeenCalled();
    });

    it('offers no delete for the only user', () => {
        renderRows([rehan]);
        expect(screen.getByRole('button', { name: 'Edit Rehan' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Delete Rehan' })).not.toBeInTheDocument();
    });

    it('recolors a meal kind, sending only what changed', async () => {
        renderRows();
        fireEvent.click(screen.getByRole('button', { name: 'Edit Dairy' }));
        fireEvent.change(screen.getByLabelText('Color of Dairy'), { target: { value: '#112233' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save meal kind' }));

        await waitFor(() => expect(fetchRecipeKinds).toHaveBeenCalledTimes(1));
        expect(recipeKindsAPI.updateRecipeKind).toHaveBeenCalledWith(5, { color: '#112233' });
    });

    it('sends nothing when an edit changes nothing', () => {
        renderRows();
        fireEvent.click(screen.getByRole('button', { name: 'Edit Dairy' }));
        fireEvent.click(screen.getByRole('button', { name: 'Save meal kind' }));

        expect(recipeKindsAPI.updateRecipeKind).not.toHaveBeenCalled();
        expect(screen.getByText('Dairy')).toBeInTheDocument();
    });

    it('saves the swipe style, and offers it on touch devices only', () => {
        renderRows();
        expect(screen.getByRole('radio', { name: /iPhone/ })).toBeChecked();
        fireEvent.click(screen.getByRole('radio', { name: /Android/ }));
        expect(screen.getByRole('radio', { name: /Android/ })).toBeChecked();
        expect(localStorage.getItem(SWIPE_STYLE_KEY)).toBe('android');
    });

    it('hides the swipe style from a mouse', () => {
        stubPointer('mouse');
        renderRows();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Actions for Emily' })).toBeInTheDocument();
    });
});
