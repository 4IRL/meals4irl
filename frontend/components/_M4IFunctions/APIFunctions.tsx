import { Dispatch, SetStateAction } from "react";
import { recipeKindsAPI } from "../../apiServiceClasses/recipeKindsAPI";
import { usersAPI } from "../../apiServiceClasses/usersAPI";
import { RecipeKind, User } from "../../types/MealPlanTypes";

type Setters = {
    setRecipeKinds: Dispatch<SetStateAction<RecipeKind[]>>;
    setUsers: Dispatch<SetStateAction<User[]>>;
    setLoading: Dispatch<SetStateAction<boolean>>;
    setError: Dispatch<SetStateAction<string | null>>;
};

export const fetchRecipeKinds = async ({ setRecipeKinds, setLoading, setError }: Pick<Setters, 'setRecipeKinds' | 'setLoading' | 'setError'>) => {
    try {
        const recipeKinds = await recipeKindsAPI.getRecipeKinds();
        setRecipeKinds(recipeKinds);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load recipe kinds');
        console.error('Load recipe kinds error:', err);
        return null;
    } finally {
        setLoading(false);
    }
};

export const fetchUsers = async ({ setUsers, setLoading, setError }: Pick<Setters, 'setUsers' | 'setLoading' | 'setError'>) => {
    try {
        const users = await usersAPI.getUsers();
        setUsers(users);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load users');
        console.error('Load users error:', err);
        return null;
    } finally {
        setLoading(false);
    }
};