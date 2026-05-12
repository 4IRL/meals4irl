import { Dispatch, SetStateAction } from "react";
import { usersAPI } from "../../../apiServiceClasses/usersAPI.ts";
import { recipesAPI } from "../../../apiServiceClasses/recipesAPI.ts";
import { mealPlanAPI } from "../../../apiServiceClasses/mealPlanAPI.ts";
import { MealPlan, MealPlanCreate, Recipe, User } from "../../../types/MealPlanTypes.ts";

type BaseSetters = {
    setLoading: Dispatch<SetStateAction<boolean>>;
    setError: Dispatch<SetStateAction<string | null>>;
};

type FetchRecipesSetters = BaseSetters & { setRecipes: Dispatch<SetStateAction<Recipe[]>> };
type FetchUsersSetters = BaseSetters & { setUsers: Dispatch<SetStateAction<User[]>> };
type FetchMealPlansSetters = BaseSetters & {
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
    dateWeekStartsWith: Date;
};
type HandleMealSelectArgs = FetchMealPlansSetters & {
    selectedCell: MealPlan | MealPlanCreate | null;
    users: User[];
    setShowMealSelectionPanel: Dispatch<SetStateAction<boolean>>;
    setShowRecipePanel: Dispatch<SetStateAction<boolean>>;
    setShowCreateRecipeModal: Dispatch<SetStateAction<boolean>>;
};

export const fetchRecipes = async ({ setRecipes, setLoading, setError }: FetchRecipesSetters) => {
    try {
        const recipes = await recipesAPI.getRecipes();
        setRecipes(recipes);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load recipes');
        console.error('Load recipes error:', err);
        return null;
    } finally {
        setLoading(false);
    }
};

export const fetchUsers = async ({ setUsers, setLoading, setError }: FetchUsersSetters) => {
    try {
        const users = await usersAPI.getUsers();
        setUsers(users);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load users');
        console.error('Load user error:', err);
        return null;
    } finally {
        setLoading(false);
    }
};

export const fetchMealPlans = async ({ setMealPlans, setLoading, setError, dateWeekStartsWith }: FetchMealPlansSetters) => {
    try {
        const mealPlans = await mealPlanAPI.getMealPlansDateBounded(dateWeekStartsWith);
        setMealPlans(mealPlans);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load meal plan');
        console.error('Load meal plan error:', err);
        return null;
    } finally {
        setLoading(false);
    }
};

export const handleMealSelect = async (
    { selectedCell, users, setMealPlans, setLoading, setError, dateWeekStartsWith, setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal }: HandleMealSelectArgs,
    recipe_id: number,
    user_id?: number
): Promise<void> => {
    if (!selectedCell) return;

    const closeAll = () => {
        setShowMealSelectionPanel(false);
        setShowRecipePanel(false);
        setShowCreateRecipeModal(false);
    };

    try {
        if (user_id) {
            await mealPlanAPI.createMealPlan({
                date: selectedCell.date,
                mealOfDay: selectedCell.mealOfDay,
                recipe_id,
                user_id,
            });
        } else {
            await Promise.all(users.map(async (user: User) => {
                await mealPlanAPI.createMealPlan({
                    date: selectedCell.date,
                    mealOfDay: selectedCell.mealOfDay,
                    recipe_id,
                    user_id: user.id,
                });
            }));
        }
        await fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith });
        closeAll();
    } catch (error) {
        console.error('Error handling meal plan item:', error);
    }
};
