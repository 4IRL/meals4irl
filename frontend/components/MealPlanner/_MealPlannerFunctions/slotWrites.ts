import { APIError } from '@/api/baseAPI';
import { mealPlanAPI } from '@/api/mealPlanAPI';
import { describeSlot, sameMeals, sameSlotRows, slotLabel, slotRows, slotUsers } from '@/lib/mealSlots';
import type { MealPlan, MealPlanCellSelection, Recipe, User } from '@/types/MealPlanTypes';

// Writes to one planner slot. The API has no transaction across rows, so each write:
// 1. re-reads the slot and stops if it no longer holds what the screen showed (a kiosk
//    can show a plan that is hours old);
// 2. changes only rows it has just read, by id, never "whatever is in the slot";
// 3. after a failure, re-reads the slot and says what it holds, since a request that got
//    no answer may have worked.
// A slot with a `user_id` is one person's part of a split slot: only that person's rows are read,
// compared and changed, so another person's meal is never touched and never in the way.

type SlotWriteArgs = {
    slot: MealPlanCellSelection;
    // The slot's rows on screen at the tap.
    shownRows: MealPlan[];
    users: User[];
    // For the messages only.
    recipes: Recipe[];
};

type ReplaceSlotArgs = SlotWriteArgs & {
    recipe_id: number;
    // Set when everyone gets a meal that was already somebody's leftover.
    leftover?: boolean;
};

// `error` is set when nothing or only part was saved; `notice` is a warning beside a saved meal.
export type ReplaceSlotResult = { saved: true; notice: string | null } | { saved: false; error: string };
// `left`: after an error, the rows that may still be in the slot; null when another device
// changed it, so a later clear is not the rest of this one.
export type ClearSlotResult = { deleted: MealPlan[]; error: string | null; left: MealPlan[] | null };

const readSlot = async (slot: MealPlanCellSelection): Promise<MealPlan[]> =>
    slotRows(await mealPlanAPI.getSlotMealPlans(slot.date, slot.mealOfDay), slot);
// null when the slot could not be read.
const tryReadSlot = (slot: MealPlanCellSelection): Promise<MealPlan[] | null> => readSlot(slot).catch(() => null);

const failuresOf = (results: PromiseSettledResult<unknown>[]): unknown[] =>
    results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));

const logFailures = (action: string, failures: unknown[]) =>
    // Logged in every build: these also cover failures BaseAPI never logs.
    failures.forEach(failure => console.error(`Error ${action}:`, failure));

// Re-reads the slot before a write; `error` is why the write must not run.
const checkSlot = async ({ slot, shownRows, users, recipes }: SlotWriteArgs): Promise<MealPlan[] | { error: string; changed: boolean }> => {
    const rows = await tryReadSlot(slot);
    const stop = (error: string, changed: boolean) => ({ error, changed });
    if (rows === null) return stop(`Couldn't reach the planner, so ${slotLabel(slot, users)} was not changed. Try again.`, false);
    if (sameSlotRows(rows, shownRows)) return rows;
    return stop(`${slotLabel(slot, users)} was changed on another device, so it was left as it is. It is now ${describeSlot(rows, recipes, users)}.`, true);
};

const unknownOutcome = (slot: MealPlanCellSelection, users: User[]): string =>
    `Lost the connection while changing ${slotLabel(slot, users)}. Check what it holds before trying again.`;

const changedMeanwhile = (slot: MealPlanCellSelection, users: User[]): string => `${slotLabel(slot, users)} was changed on another device at the same time.`;

// Puts a recipe in the slot, replacing what it held. The order never leaves a gap or a
// second meal behind:
// 1. every row already there is changed to the new recipe in place, and users without a row
//    get one, so no user passes through an empty slot;
// 2. only then are surplus rows (a slot stacked before F36) deleted. They already hold the
//    new recipe, so a delete that fails leaves a harmless duplicate, not a second meal.
// If step 1 fails partway, the changed rows are put back.
export const replaceSlot = async (args: ReplaceSlotArgs): Promise<ReplaceSlotResult> => {
    const { slot, recipes, recipe_id, leftover = false } = args;
    const users = slotUsers(slot, args.users);
    const checked = await checkSlot({ ...args, users });
    if ('error' in checked) return { saved: false, error: checked.error };

    const hasNewMeal = (row: MealPlan) => row.recipe_id === recipe_id && row.leftover === leftover;
    const before = checked;
    const targetUserIds = users.map(user => user.id);
    const missingUserIds = targetUserIds.filter(id => !before.some(row => row.user_id === id));

    const created: MealPlan[] = [];
    const results = await Promise.allSettled([
        ...before.map(row => mealPlanAPI.updateMealPlan(row.id, { recipe_id, leftover })),
        ...missingUserIds.map(async id => {
            created.push(await mealPlanAPI.createMealPlan({ date: slot.date, mealOfDay: slot.mealOfDay, recipe_id, user_id: id, ...(leftover && { leftover }) }));
        }),
    ]);
    const failures = failuresOf(results);

    if (failures.length > 0) {
        logFailures('handling meal plan item', failures);
        const now = await tryReadSlot(slot);
        const reachedAnyway = now !== null && now.every(hasNewMeal)
            && targetUserIds.every(id => now.some(row => row.user_id === id));
        if (!reachedAnyway) return { saved: false, error: await putBack({ slot, users, recipes, before, created, now, hasNewMeal }) };
    }

    // The newest row of each user stays; the others hold the same recipe by now.
    const surplus = before.filter(row => before.some(other => other.user_id === row.user_id && other.id > row.id));
    logFailures('removing a duplicate meal plan row', failuresOf(
        await Promise.allSettled(surplus.map(row => mealPlanAPI.deleteMealPlan(row.id)))
    ));

    // Another device writing at the same moment can still add a second meal, or clear this one.
    const after = await tryReadSlot(slot);
    if (after === null) return { saved: true, notice: null };
    const others = after.some(row => !hasNewMeal(row));
    const missing = targetUserIds.some(id => !after.some(row => row.user_id === id));
    if (!others && !missing) return { saved: true, notice: null };
    const advice = others ? 'Pick the meal again to keep only that one.' : 'Pick the meal again if you still want it.';
    return { saved: true, notice: `${changedMeanwhile(slot, users)} It is now ${describeSlot(after, recipes, users)}. ${advice}` };
};

type PutBackArgs = Omit<SlotWriteArgs, 'shownRows'> & {
    before: MealPlan[];
    created: MealPlan[];
    // The slot after the failure; null when it could not be read.
    now: MealPlan[] | null;
    hasNewMeal: (row: MealPlan) => boolean;
};

// Returns a half-saved slot to the rows it held, then reports what it really holds.
const putBack = async ({ slot, users, recipes, before, created, now, hasNewMeal }: PutBackArgs): Promise<string> => {
    // Only rows this save changed; one that someone else changed since is left alone.
    const changed = before.filter(row => {
        const current = now?.find(({ id }) => id === row.id);
        return now === null || (current !== undefined && hasNewMeal(current));
    });
    logFailures('putting a meal back', failuresOf(await Promise.allSettled([
        ...changed.map(({ id, recipe_id: oldRecipeId, leftover }) => mealPlanAPI.updateMealPlan(id, { recipe_id: oldRecipeId, leftover })),
        ...created.map(row => mealPlanAPI.deleteMealPlan(row.id)),
    ])));

    const after = await tryReadSlot(slot);
    if (after === null) return unknownOutcome(slot, users);
    const isBack = before.every(row => after.some(current => sameSlotRows([row], [current])))
        && !after.some(row => hasNewMeal(row) && !before.some(({ id }) => id === row.id));
    const holds = describeSlot(after, recipes, users);
    return isBack
        ? `Couldn't save the meal. ${slotLabel(slot, users)} is still ${holds}.`
        : `Only part of the change was saved. ${slotLabel(slot, users)} is now ${holds}. Pick the meal again to finish.`;
};

// Deletes exactly the rows shown. Rows already deleted stay deleted when another fails.
export const clearSlot = async (args: SlotWriteArgs): Promise<ClearSlotResult> => {
    const { slot, recipes } = args;
    const users = slotUsers(slot, args.users);
    const checked = await checkSlot({ ...args, users });
    if ('error' in checked) return { deleted: [], error: checked.error, left: checked.changed ? null : args.shownRows };

    const results = await Promise.allSettled(checked.map(row => mealPlanAPI.deleteMealPlan(row.id)));
    const isGone = (result: PromiseSettledResult<unknown>) =>
        result.status === 'fulfilled' || (result.reason instanceof APIError && result.reason.status === 404);
    const unsure = checked.filter((_row, i) => !isGone(results[i]));
    // The rows as the server deleted them, should one have changed since the read. A 404 row
    // was deleted by someone else, so it is not this clear's to undo.
    const deleted = results.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []));
    if (unsure.length === 0) return { deleted, error: null, left: [] };

    logFailures('clearing a planned meal', failuresOf(results));
    const now = await tryReadSlot(slot);
    if (now === null) return { deleted, error: unknownOutcome(slot, users), left: unsure };
    const left = unsure.filter(row => now.some(({ id }) => id === row.id));
    // A delete that got no answer may have worked.
    if (left.length === 0) return { deleted: [...deleted, ...unsure], error: null, left: [] };
    return {
        deleted,
        left,
        error: left.length === checked.length
            ? `Couldn't clear ${slotLabel(slot, users)}. It is still ${describeSlot(now, recipes, users)}.`
            : `Only part of ${slotLabel(slot, users)} was cleared. Still planned: ${describeSlot(now, recipes, users)}. Clear it again to finish.`,
    };
};

type RestoreSlotArgs = Omit<SlotWriteArgs, 'shownRows'> & { deleted: MealPlan[] };

// `canRetry`: the slot may still be empty, so the Undo offer should stay. A retry is safe
// because every attempt reads the slot first.
export type RestoreSlotResult = { error: string | null; canRetry: boolean };

// Undoes a clear by adding the deleted rows again, unless the slot was filled since.
export const restoreSlot = async ({ slot, deleted, users: allUsers, recipes }: RestoreSlotArgs): Promise<RestoreSlotResult> => {
    const users = slotUsers(slot, allUsers);
    const done = { error: null, canRetry: false };
    const label = slotLabel(slot, users);
    const before = await tryReadSlot(slot);
    if (before === null) return { error: `Couldn't reach the planner to put ${label} back. Try Undo again.`, canRetry: true };
    // An earlier attempt whose answers were lost may have worked.
    if (sameMeals(before, deleted)) return done;
    if (before.length > 0) return { error: `Couldn't undo: ${label} is now ${describeSlot(before, recipes, users)}.`, canRetry: false };

    // One at a time, oldest first: in a slot stacked before F36 the newest id marks the last
    // pick, which clean_stacked_meal_slots.py keeps. A failed row is skipped rather than
    // stopping there, which would bring back only the old meals.
    const failures: unknown[] = [];
    for (const { recipe_id, user_id, leftover } of [...deleted].sort((a, b) => a.id - b.id)) {
        try {
            await mealPlanAPI.createMealPlan({ date: slot.date, mealOfDay: slot.mealOfDay, recipe_id, user_id, leftover });
        } catch (error) {
            failures.push(error);
        }
    }
    logFailures('undoing a clear', failures);

    const after = await tryReadSlot(slot);
    if (after === null) {
        return failures.length === 0 ? done : { error: `Lost the connection while putting ${label} back. Try Undo again to check it.`, canRetry: true };
    }
    if (sameMeals(after, deleted)) return done;
    const holds = describeSlot(after, recipes, users);
    if (failures.length === 0) return { error: `${changedMeanwhile(slot, users)} It is now ${holds}. Pick the meal you want.`, canRetry: false };
    if (after.length === 0) return { error: `Couldn't undo. ${label} is still empty.`, canRetry: true };
    return { error: `Couldn't undo all of it. ${label} is now ${holds}. Pick the meal you want.`, canRetry: false };
};
