import { Dispatch, SetStateAction } from "react";
import dayjs from "dayjs";
import { recipesAPI } from "@/api/recipesAPI";
import { mealPlanAPI } from "@/api/mealPlanAPI";
import { MealPlan, MealPlanCellSelection, Recipe, User } from "@/types/MealPlanTypes";
import type { ErrorSetter, LoadingSetter } from "@/types/SetterTypes";
import { PanelSetters, closeAllPanels } from "./UIFunctions";

// setError is required: the planner renders both recipe and meal-plan failures,
// so every caller must report them. setLoading stays optional because some
// refetches (the post-create recipe reload, the meal-select refetch) deliberately
// leave the current content in place rather than swapping in a placeholder.
type PlannerStatusSetters = {
    setLoading?: LoadingSetter;
    setError: ErrorSetter;
};

type FetchRecipesSetters = PlannerStatusSetters & { setRecipes: Dispatch<SetStateAction<Recipe[]>> };
type FetchMealPlansSetters = PlannerStatusSetters & {
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
    dateWeekStartsWith: Date;
};
type HandleMealSelectArgs = FetchMealPlansSetters & {
    panelSetters: PanelSetters;
    // A non-blocking notice shown above the grid, separate from setError (whose
    // load-failure message replaces the grid): a leftover failure keeps the grid up.
    setLeftoverError: ErrorSetter;
    selectedCell: MealPlan | MealPlanCellSelection | null;
    users: User[];
};

export const fetchRecipes = async ({ setRecipes, setLoading, setError }: FetchRecipesSetters) => {
    // Status reflects this attempt only. Clearing the previous error up front,
    // rather than on success, means a retry shows the loading state instead of
    // the stale message it is retrying from.
    setLoading?.(true);
    setError(null);
    try {
        const recipes = await recipesAPI.getRecipes();
        setRecipes(recipes);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load recipes');
        // BaseAPI.request already logs every non-404 failure in all builds and the
        // message reaches the UI through setError, so this DEV-only log adds context
        // without a duplicate in production.
        if (import.meta.env.DEV) {
            console.error('Load recipes error:', err);
        }
        return null;
    } finally {
        setLoading?.(false);
    }
};

export const fetchMealPlans = async ({ setMealPlans, setLoading, setError, dateWeekStartsWith }: FetchMealPlansSetters) => {
    // Every fetch flips loading, not just the first: mealPlans still holds the
    // previously-loaded week, so without this the grid would keep rendering that
    // week's cells under the new week's dates for as long as the request is in flight.
    setLoading?.(true);
    setError(null);
    try {
        const mealPlans = await mealPlanAPI.getMealPlansDateBounded(dateWeekStartsWith);
        setMealPlans(mealPlans);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load meal plan');
        // DEV-only for the same reason as in fetchRecipes.
        if (import.meta.env.DEV) {
            console.error('Load meal plan error:', err);
        }
        return null;
    } finally {
        setLoading?.(false);
    }
};

const LEFTOVER_LUNCH_DAYS_AFTER_DINNER = 2;

// Offers to fill Lunch LEFTOVER_LUNCH_DAYS_AFTER_DINNER days after a dinner with
// leftovers, for each dinner user whose lunch that day is still empty. Users who
// already have a lunch are skipped and named in the prompt. Resolves false when any
// leftover POST failed (each failure is logged); a failed lookup rejects instead.
const offerLeftoverLunch = async (
    dinnerDate: Date,
    recipe_id: number,
    dinnerUserIds: number[],
    users: User[],
): Promise<boolean> => {
    const target = new Date(dinnerDate);
    target.setDate(target.getDate() + LEFTOVER_LUNCH_DAYS_AFTER_DINNER);
    const targetKey = dayjs(target).format('YYYY-MM-DD');

    const plans = await mealPlanAPI.getMealPlansDateBounded(target);
    const filled = new Set(
        plans
            .filter((plan: MealPlan) => plan.mealOfDay === 'Lunch' && dayjs(plan.date).format('YYYY-MM-DD') === targetKey)
            .map((plan: MealPlan) => plan.user_id)
    );
    const toFill = dinnerUserIds.filter((id: number) => !filled.has(id));
    const skipped = dinnerUserIds.filter((id: number) => filled.has(id));
    if (toFill.length === 0) return true;

    const nameOf = (id: number): string => users.find((user: User) => user.id === id)?.name ?? `User ${id}`;
    const message =
        `Add leftovers of this dinner for Lunch on ${dayjs(target).format('ddd M/D')} for ${toFill.map(nameOf).join(', ')}?`
        + (skipped.length ? `\nSkipped (lunch already planned): ${skipped.map(nameOf).join(', ')}.` : '');
    if (!window.confirm(message)) return true;

    // allSettled, not all: the caller's refetch must wait for every POST, so a
    // lunch saved alongside a failed one still shows in the grid.
    const results = await Promise.allSettled(toFill.map((user_id: number) =>
        mealPlanAPI.createMealPlan({ date: target, mealOfDay: 'Lunch', recipe_id, user_id, leftover: true })
    ));
    let allSaved = true;
    results.forEach((result, i: number) => {
        if (result.status === 'rejected') {
            allSaved = false;
            console.error(`Error adding leftover lunch for user ${toFill[i]} on ${targetKey}:`, result.reason);
        }
    });
    return allSaved;
};

const LEFTOVER_LUNCH_FAILURE_MESSAGE = "Couldn't add the leftover lunch. The dinner was saved; add the lunch by hand.";

export const handleMealSelect = async (
    { selectedCell, users, setMealPlans, setLoading, setError, setLeftoverError, dateWeekStartsWith, panelSetters }: HandleMealSelectArgs,
    recipe_id: number,
    user_id?: number
): Promise<void> => {
    if (!selectedCell) return;
    // The user's next pick is the retry, so it clears the previous notice (U7).
    setLeftoverError(null);

    try {
        if (user_id !== undefined) {
            await mealPlanAPI.createMealPlan({
                date: selectedCell.date,
                mealOfDay: selectedCell.mealOfDay,
                recipe_id,
                user_id,
            });
        } else {
            await Promise.all(users.map((user: User) =>
                mealPlanAPI.createMealPlan({
                    date: selectedCell.date,
                    mealOfDay: selectedCell.mealOfDay,
                    recipe_id,
                    user_id: user.id,
                })
            ));
        }
        let leftoverFailed = false;
        if (selectedCell.mealOfDay === 'Dinner') {
            const dinnerUserIds = user_id !== undefined ? [user_id] : users.map((user: User) => user.id);
            // The no-duplicate rule lives only here: the mealplan table has no unique constraint.
            try {
                leftoverFailed = !(await offerLeftoverLunch(new Date(selectedCell.date), recipe_id, dinnerUserIds, users));
            } catch (error) {
                // The dinner is saved; the refetch below still runs, then the failure is shown.
                console.error('Error adding leftover lunch:', error);
                leftoverFailed = true;
            }
        }
        await fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith });
        // After the refetch, so the grid already shows what did save next to the notice.
        if (leftoverFailed) setLeftoverError(LEFTOVER_LUNCH_FAILURE_MESSAGE);
        closeAllPanels(panelSetters);
    } catch (error) {
        // Logged in every build: this catch also sees non-API failures that BaseAPI
        // never logs, and nothing else surfaces them.
        console.error('Error handling meal plan item:', error);
    }
};
