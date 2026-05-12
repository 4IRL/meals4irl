import { Dispatch, SetStateAction } from "react";
import { recipeKindsAPI } from "../../apiServiceClasses/recipeKindsAPI";
import { usersAPI } from "../../apiServiceClasses/usersAPI";
import { RecipeKind, User } from "../../types/MealPlanTypes";

type BaseSetters = {
    setLoading?: Dispatch<SetStateAction<boolean>>;
    setError?: Dispatch<SetStateAction<string | null>>;
};

type FetchRecipeKindsSetters = BaseSetters & { setRecipeKinds: Dispatch<SetStateAction<RecipeKind[]>> };
type FetchUsersSetters = BaseSetters & { setUsers: Dispatch<SetStateAction<User[]>> };

export const fetchRecipeKinds = async ({ setRecipeKinds, setLoading, setError }: FetchRecipeKindsSetters) => {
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
