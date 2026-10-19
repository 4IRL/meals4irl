import { Dispatch, SetStateAction } from "react";
import { recipeKindsAPI } from "@/api/recipeKindsAPI";
import { usersAPI } from "@/api/usersAPI";
import { RecipeKind, User } from "@/types/MealPlanTypes";
import type { BaseSetters } from "@/types/SetterTypes";

type FetchRecipeKindsSetters = BaseSetters & { setRecipeKinds: Dispatch<SetStateAction<RecipeKind[]>> };
type FetchUsersSetters = BaseSetters & { setUsers: Dispatch<SetStateAction<User[]>> };

export const fetchRecipeKinds = async ({ setRecipeKinds, setLoading, setError }: FetchRecipeKindsSetters) => {
    // Status reflects this attempt only, matching the meal-planner fetchers:
    // loading flips on and the previous error clears before the request starts.
    setLoading?.(true);
    setError?.(null);
    try {
        const recipeKinds = await recipeKindsAPI.getRecipeKinds();
        setRecipeKinds(recipeKinds);
    } catch (err) {
        setError?.(err instanceof Error ? err.message : 'Failed to load recipe kinds');
        console.error('Load recipe kinds error:', err);
        return null;
    } finally {
        setLoading?.(false);
    }
};

export const fetchUsers = async ({ setUsers, setLoading, setError }: FetchUsersSetters) => {
    setLoading?.(true);
    setError?.(null);
    try {
        const users = await usersAPI.getUsers();
        setUsers(users);
    } catch (err) {
        setError?.(err instanceof Error ? err.message : 'Failed to load users');
        console.error('Load users error:', err);
        return null;
    } finally {
        setLoading?.(false);
    }
};
