import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import type { Dispatch, SetStateAction } from 'react';

import type { RecipeKind, User } from '@/types/MealPlanTypes';
import { fetchRecipeKinds, fetchUsers } from '@/components/_M4IFunctions/APIFunctions';
import { recipeKindsAPI } from '@/api/recipeKindsAPI';
import { usersAPI } from '@/api/usersAPI';

vi.mock('@/api/recipeKindsAPI', () => ({
    recipeKindsAPI: { getRecipeKinds: vi.fn() },
}));
vi.mock('@/api/usersAPI', () => ({
    usersAPI: { getUsers: vi.fn() },
}));

const getRecipeKinds = vi.mocked(recipeKindsAPI.getRecipeKinds);
const getUsers = vi.mocked(usersAPI.getUsers);

let setRecipeKinds: Mock<Dispatch<SetStateAction<RecipeKind[]>>>;
let setUsers: Mock<Dispatch<SetStateAction<User[]>>>;
let setLoading: Mock<Dispatch<SetStateAction<boolean>>>;
let setError: Mock<Dispatch<SetStateAction<string | null>>>;

beforeEach(() => {
    vi.clearAllMocks();
    setRecipeKinds = vi.fn();
    setUsers = vi.fn();
    setLoading = vi.fn();
    setError = vi.fn();
    // The failure paths log deliberately; keep the suite output readable.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

// fetchRecipeKinds and fetchUsers report status the same way as the
// meal-planner fetchers (fetchRecipes, fetchMealPlans).
describe('fetchRecipeKinds status reporting', () => {
    it('reports loading for the duration of the request and clears the previous error', async () => {
        getRecipeKinds.mockResolvedValue([]);

        await fetchRecipeKinds({ setRecipeKinds, setLoading, setError });

        expect(setLoading.mock.calls).toEqual([[true], [false]]);
        expect(setError.mock.calls).toEqual([[null]]);
        expect(setRecipeKinds).toHaveBeenCalledWith([]);
    });

    it('surfaces the failure message and stops loading when the request rejects', async () => {
        getRecipeKinds.mockRejectedValue(new Error('Network request failed'));

        await fetchRecipeKinds({ setRecipeKinds, setLoading, setError });

        expect(setError.mock.calls).toEqual([[null], ['Network request failed']]);
        expect(setRecipeKinds).not.toHaveBeenCalled();
        expect(setLoading.mock.calls).toEqual([[true], [false]]);
    });

    it('falls back to a generic message when the rejection is not an Error', async () => {
        getRecipeKinds.mockRejectedValue('socket hang up');

        await fetchRecipeKinds({ setRecipeKinds, setLoading, setError });

        expect(setError).toHaveBeenLastCalledWith('Failed to load recipe kinds');
    });

    it('works without status setters', async () => {
        getRecipeKinds.mockResolvedValue([]);

        await fetchRecipeKinds({ setRecipeKinds });

        expect(setRecipeKinds).toHaveBeenCalledWith([]);
    });

    it('resolves to null without status setters when the request rejects', async () => {
        getRecipeKinds.mockRejectedValue(new Error('Network request failed'));

        await expect(fetchRecipeKinds({ setRecipeKinds })).resolves.toBeNull();
        expect(setRecipeKinds).not.toHaveBeenCalled();
    });
});

describe('fetchUsers status reporting', () => {
    it('reports loading for the duration of the request and clears the previous error', async () => {
        getUsers.mockResolvedValue([]);

        await fetchUsers({ setUsers, setLoading, setError });

        expect(setLoading.mock.calls).toEqual([[true], [false]]);
        expect(setError.mock.calls).toEqual([[null]]);
        expect(setUsers).toHaveBeenCalledWith([]);
    });

    it('surfaces the failure message and stops loading when the request rejects', async () => {
        getUsers.mockRejectedValue(new Error('Network request failed'));

        await fetchUsers({ setUsers, setLoading, setError });

        expect(setError.mock.calls).toEqual([[null], ['Network request failed']]);
        expect(setUsers).not.toHaveBeenCalled();
        expect(setLoading.mock.calls).toEqual([[true], [false]]);
    });

    it('falls back to a generic message when the rejection is not an Error', async () => {
        getUsers.mockRejectedValue('socket hang up');

        await fetchUsers({ setUsers, setLoading, setError });

        expect(setError).toHaveBeenLastCalledWith('Failed to load users');
    });

    it('works without status setters', async () => {
        getUsers.mockResolvedValue([]);

        await fetchUsers({ setUsers });

        expect(setUsers).toHaveBeenCalledWith([]);
    });

    it('resolves to null without status setters when the request rejects', async () => {
        getUsers.mockRejectedValue(new Error('Network request failed'));

        await expect(fetchUsers({ setUsers })).resolves.toBeNull();
        expect(setUsers).not.toHaveBeenCalled();
    });
});
