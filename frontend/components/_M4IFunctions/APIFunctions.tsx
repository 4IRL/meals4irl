import { recipeKindsAPI } from "../../apiServiceClasses/recipeKindsAPI";
import { usersAPI } from "../../apiServiceClasses/usersAPI";

import { setError, setLoading, setRecipeKinds, setUsers } from "../M4IStates";

export const fetchRecipeKinds = async () => {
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

export const fetchUsers = async () => {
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