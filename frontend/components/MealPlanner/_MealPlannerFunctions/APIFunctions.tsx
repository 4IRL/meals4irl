import { Dispatch, SetStateAction } from "react";
import dayjs from "dayjs";
import { recipesAPI } from "@/api/recipesAPI";
import { mealPlanAPI } from "@/api/mealPlanAPI";
import { slotUsers } from "@/lib/mealSlots";
import { MealPlan, MealPlanCellSelection, Recipe, User } from "@/types/MealPlanTypes";
import type { ErrorSetter } from "@/types/SetterTypes";
import { replaceSlot } from "./slotWrites";
import { PanelSetters, closeAllPanels } from "./UIFunctions";

// setError is required: the planner renders both recipe and meal-plan failures,
// so every caller must report them. setLoading stays optional because the
// post-create recipe reload deliberately leaves the current content in place
// rather than swapping in a placeholder; the post-save meal-plan refetches go
// through the planner's reloadMealPlans, which is silent the same way.
type PlannerStatusSetters = {
    // Callers pass only booleans; useState setters and
    // Mock<Dispatch<SetStateAction<boolean>>> still assign to this, and so does the
    // planner's plain loadMealPlans wrapper.
    setLoading?: (loading: boolean) => void;
    setError: ErrorSetter;
};

type FetchRecipesSetters = PlannerStatusSetters & { setRecipes: Dispatch<SetStateAction<Recipe[]>> };
type FetchMealPlansSetters = PlannerStatusSetters & {
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
    dateWeekStartsWith: Date;
    // False once a newer fetch has started: a late response then writes nothing.
    // Omitted, every response writes.
    isLatest?: () => boolean;
};
// The planner's silent refetch of whichever week is selected when it runs.
type ReloadMealPlans = () => Promise<unknown>;
type HandleMealSelectArgs = {
    panelSetters: PanelSetters;
    // A non-blocking notice shown above the grid: a leftover failure keeps the grid up.
    setLeftoverError: ErrorSetter;
    // Receives the leftover-lunch offer after a dinner; the planner shows it as a dialog.
    setLeftoverOffer: Dispatch<SetStateAction<LeftoverOffer | null>>;
    // A pick that was not (fully) saved, or saved beside someone else's change.
    setSlotError: ErrorSetter;
    // With a `user_id`, the pick is for that person only.
    selectedCell: MealPlanCellSelection | null;
    // The selected slot's rows on screen at the tap; the pick replaces exactly these.
    shownRows: MealPlan[];
    users: User[];
    // For the messages only.
    recipes: Recipe[];
    reloadMealPlans: ReloadMealPlans;
    // False once the planner has moved to another week since the tap.
    isWeekCurrent: () => boolean;
    // False once another cell has been opened since the tap, whose panels must stay open.
    isCellCurrent: () => boolean;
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

export const fetchMealPlans = async ({ setMealPlans, setLoading, setError, dateWeekStartsWith, isLatest }: FetchMealPlansSetters) => {
    const latest = isLatest ?? (() => true);
    // Every fetch flips loading, not just the first: mealPlans still holds the
    // previously-loaded week, so without this the grid would keep rendering that
    // week's cells under the new week's dates for as long as the request is in flight.
    setLoading?.(true);
    setError(null);
    try {
        const mealPlans = await mealPlanAPI.getMealPlansDateBounded(dateWeekStartsWith);
        if (latest()) setMealPlans(mealPlans);
    } catch (err) {
        if (latest()) setError(err instanceof Error ? err.message : 'Failed to load meal plan');
        // DEV-only for the same reason as in fetchRecipes.
        if (import.meta.env.DEV) {
            console.error('Load meal plan error:', err);
        }
        return null;
    } finally {
        if (latest()) setLoading?.(false);
    }
};

export const LEFTOVER_LUNCH_DAYS_AFTER_DINNER = 2;
export const LEFTOVER_LUNCH_FAILURE_MESSAGE = "Couldn't add the leftover lunch. The dinner was saved; add the lunch by hand.";

export type LeftoverOfferUser = { id: number; name: string };

// What the planner's "Add leftovers?" dialog offers after a dinner is saved:
// Lunch on `date` with `recipe_id`, for the dinner users whose lunch that day is
// still empty (`toFill`). `skipped` already have a lunch and are only named.
export type LeftoverOffer = {
    date: Date;
    recipe_id: number;
    toFill: LeftoverOfferUser[];
    skipped: LeftoverOfferUser[];
};

// Looks up the lunch LEFTOVER_LUNCH_DAYS_AFTER_DINNER days after a dinner and
// returns the offer, or null when every dinner user already has that lunch.
// A failed lookup rejects.
const findLeftoverOffer = async (
    dinnerDate: Date,
    recipe_id: number,
    dinnerUserIds: number[],
    users: User[],
): Promise<LeftoverOffer | null> => {
    const target = new Date(dinnerDate);
    target.setDate(target.getDate() + LEFTOVER_LUNCH_DAYS_AFTER_DINNER);
    const targetKey = dayjs(target).format('YYYY-MM-DD');

    const plans = await mealPlanAPI.getMealPlansDateBounded(target);
    const filled = new Set(
        plans
            .filter((plan: MealPlan) => plan.mealOfDay === 'Lunch' && dayjs(plan.date).format('YYYY-MM-DD') === targetKey)
            .map((plan: MealPlan) => plan.user_id)
    );
    const toOfferUser = (id: number): LeftoverOfferUser =>
        ({ id, name: users.find((user: User) => user.id === id)?.name ?? `User ${id}` });
    const toFill = dinnerUserIds.filter((id: number) => !filled.has(id)).map(toOfferUser);
    if (toFill.length === 0) return null;
    const skipped = dinnerUserIds.filter((id: number) => filled.has(id)).map(toOfferUser);
    return { date: target, recipe_id, toFill, skipped };
};

type AddLeftoverLunchesArgs = {
    offer: LeftoverOffer;
    userIds: number[];
    setLeftoverOffer: Dispatch<SetStateAction<LeftoverOffer | null>>;
    setLeftoverError: ErrorSetter;
    reloadMealPlans: ReloadMealPlans;
};

// The dialog's confirm: creates a leftover Lunch for each checked user, closes
// the dialog, refetches, and shows the notice when any POST failed (each
// failure is logged with its user and date).
export const addLeftoverLunches = async (
    { offer, userIds, setLeftoverOffer, setLeftoverError, reloadMealPlans }: AddLeftoverLunchesArgs,
): Promise<void> => {
    const targetKey = dayjs(offer.date).format('YYYY-MM-DD');
    // allSettled, not all: the refetch must wait for every POST, so a lunch
    // saved alongside a failed one still shows in the grid.
    const results = await Promise.allSettled(userIds.map((user_id: number) =>
        mealPlanAPI.createMealPlan({ date: offer.date, mealOfDay: 'Lunch', recipe_id: offer.recipe_id, user_id, leftover: true })
    ));
    results.forEach((result, i: number) => {
        if (result.status === 'rejected') {
            console.error(`Error adding leftover lunch for user ${userIds[i]} on ${targetKey}:`, result.reason);
        }
    });
    setLeftoverOffer(null);
    await reloadMealPlans();
    // After the refetch, so the grid already shows what did save next to the notice.
    if (!results.every((result) => result.status === 'fulfilled')) setLeftoverError(LEFTOVER_LUNCH_FAILURE_MESSAGE);
};

export const handleMealSelect = async (
    { selectedCell, shownRows, users, recipes, reloadMealPlans, isWeekCurrent, isCellCurrent, setSlotError, setLeftoverError, setLeftoverOffer, panelSetters }: HandleMealSelectArgs,
    recipe_id: number,
    leftover = false,
): Promise<void> => {
    if (!selectedCell) return;
    // The user's next pick is the retry, so it clears the previous notices and
    // any offer still open from an earlier dinner.
    setSlotError(null);
    setLeftoverError(null);
    setLeftoverOffer(null);

    try {
        const result = await replaceSlot({ slot: selectedCell, shownRows, users, recipes, recipe_id, leftover });
        if (!result.saved) {
            // The panel stays open for a retry, and the reload shows what the slot really holds.
            await reloadMealPlans();
            setSlotError(result.error);
            return;
        }
        let leftoverFailed = false;
        let offer: LeftoverOffer | null = null;
        // With a notice, the dinner may already be gone or need another pick.
        if (selectedCell.mealOfDay === 'Dinner' && !leftover && !result.notice) {
            const dinnerUserIds = slotUsers(selectedCell, users).map((user: User) => user.id);
            // The no-duplicate rule lives only in the client: the mealplan table has no unique constraint.
            try {
                offer = await findLeftoverOffer(new Date(selectedCell.date), recipe_id, dinnerUserIds, users);
            } catch (error) {
                // The dinner is saved; the refetch below still runs, then the failure is shown.
                console.error('Error adding leftover lunch:', error);
                leftoverFailed = true;
            }
        }
        await reloadMealPlans();
        // After the refetch, so the grid already shows the dinner behind the notice or dialog.
        if (leftoverFailed) setLeftoverError(LEFTOVER_LUNCH_FAILURE_MESSAGE);
        if (result.notice) setSlotError(result.notice);
        // The user moved to another week while this pick saved: the reload above already
        // showed that week, and a real failure still shows, but the offer and the panel close
        // belong to the week that was tapped, so they would land on panels opened since.
        if (!isWeekCurrent()) return;
        if (offer) setLeftoverOffer(offer);
        if (isCellCurrent()) closeAllPanels(panelSetters);
    } catch (error) {
        // Logged in every build: this catch also sees non-API failures that BaseAPI
        // never logs, and nothing else surfaces them.
        console.error('Error handling meal plan item:', error);
    }
};
