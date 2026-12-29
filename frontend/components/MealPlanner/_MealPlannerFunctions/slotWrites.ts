import { APIError } from '@/api/baseAPI';
import { mealPlanAPI } from '@/api/mealPlanAPI';
import { describeSlot, sameSlotRows, slotLabel } from '@/lib/mealSlots';
import type { MealPlan, MealPlanCellSelection, Recipe, User } from '@/types/MealPlanTypes';

// Writes to one planner slot. The API has no transaction across rows, so each write:
// 1. re-reads the slot and stops if it no longer holds what the screen showed (a kiosk
//    can show a plan that is hours old);
// 2. changes only rows it has just read, by id, never "whatever is in the slot";
// 3. after a failure, re-reads the slot and says what it holds, since a request that got
//    no answer may have worked.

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
    // One user's pick replaces only that user's rows; without it, the whole slot's.
    user_id?: number;
};

// `error` is set when nothing or only part was saved; `notice` is a warning beside a saved meal.
export type ReplaceSlotResult = { saved: true; notice: string | null } | { saved: false; error: string };
export type ClearSlotResult = { deleted: MealPlan[]; error: string | null };

const readSlot = (slot: MealPlanCellSelection): Promise<MealPlan[]> => mealPlanAPI.getSlotMealPlans(slot.date, slot.mealOfDay);
// null when the slot could not be read.
const tryReadSlot = (slot: MealPlanCellSelection): Promise<MealPlan[] | null> => readSlot(slot).catch(() => null);

const failuresOf = (results: PromiseSettledResult<unknown>[]): unknown[] =>
    results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));

const logFailures = (action: string, failures: unknown[]) =>
    // Logged in every build: these also cover failures BaseAPI never logs.
    failures.forEach(failure => console.error(`Error ${action}:`, failure));

// Re-reads the slot before a write; the string is why the write must not run.
const checkSlot = async ({ slot, shownRows, users, recipes }: SlotWriteArgs): Promise<MealPlan[] | string> => {
    const rows = await tryReadSlot(slot);
    if (rows === null) return `Couldn't reach the planner, so ${slotLabel(slot)} was not changed. Try again.`;
    if (sameSlotRows(rows, shownRows)) return rows;
    return `${slotLabel(slot)} was changed on another device, so it was left as it is. It is now ${describeSlot(rows, recipes, users)}.`;
};

const unknownOutcome = (slot: MealPlanCellSelection): string =>
    `Lost the connection while changing ${slotLabel(slot)}. Check what it holds before trying again.`;

// Puts a recipe in the slot, replacing what it held. The order never leaves a gap or a
// second meal behind:
// 1. every row already there is changed to the new recipe in place, and users without a row
//    get one, so no user passes through an empty slot;
// 2. only then are surplus rows (a slot stacked before F36) deleted. They already hold the
//    new recipe, so a delete that fails leaves a harmless duplicate, not a second meal.
// If step 1 fails partway, the changed rows are put back.
export const replaceSlot = async (args: ReplaceSlotArgs): Promise<ReplaceSlotResult> => {
    const { slot, users, recipes, recipe_id, user_id } = args;
    const checked = await checkSlot(args);
    if (typeof checked === 'string') return { saved: false, error: checked };

    const isTarget = (row: MealPlan) => user_id === undefined || row.user_id === user_id;
    const hasNewMeal = (row: MealPlan) => row.recipe_id === recipe_id && !row.leftover;
    const before = checked.filter(isTarget);
    const targetUserIds = user_id !== undefined ? [user_id] : users.map(user => user.id);
    const missingUserIds = targetUserIds.filter(id => !before.some(row => row.user_id === id));

    const created: MealPlan[] = [];
    const results = await Promise.allSettled([
        ...before.map(row => mealPlanAPI.updateMealPlan(row.id, { recipe_id, leftover: false })),
        ...missingUserIds.map(async id => {
            created.push(await mealPlanAPI.createMealPlan({ date: slot.date, mealOfDay: slot.mealOfDay, recipe_id, user_id: id }));
        }),
    ]);
    const failures = failuresOf(results);

    if (failures.length > 0) {
        logFailures('handling meal plan item', failures);
        const now = (await tryReadSlot(slot))?.filter(isTarget);
        const reachedAnyway = now !== undefined && now.every(hasNewMeal)
            && targetUserIds.every(id => now.some(row => row.user_id === id));
        if (!reachedAnyway) return { saved: false, error: await putBack({ slot, users, recipes, before, created, now, recipe_id }) };
    }

    // The newest row of each user stays; the others hold the same recipe by now.
    const surplus = before.filter(row => before.some(other => other.user_id === row.user_id && other.id > row.id));
    logFailures('removing a duplicate meal plan row', failuresOf(
        await Promise.allSettled(surplus.map(row => mealPlanAPI.deleteMealPlan(row.id)))
    ));

    // Two people filling one slot at the same moment can still both be saved.
    const after = await tryReadSlot(slot);
    const other = after?.filter(isTarget).some(row => !hasNewMeal(row));
    return {
        saved: true,
        notice: after && other
            ? `${slotLabel(slot)} was changed on another device at the same time. It is now ${describeSlot(after, recipes, users)}. Pick the meal again to keep only that one.`
            : null,
    };
};

type PutBackArgs = Omit<SlotWriteArgs, 'shownRows'> & {
    before: MealPlan[];
    created: MealPlan[];
    // The slot after the failure; undefined when it could not be read.
    now: MealPlan[] | undefined;
    recipe_id: number;
};

// Returns a half-saved slot to the rows it held, then reports what it really holds.
const putBack = async ({ slot, users, recipes, before, created, now, recipe_id }: PutBackArgs): Promise<string> => {
    // Only rows this save changed; one that someone else changed since is left alone.
    const changed = before.filter(row => {
        const current = now?.find(({ id }) => id === row.id);
        return now === undefined || (current?.recipe_id === recipe_id && !current.leftover);
    });
    logFailures('putting a meal back', failuresOf(await Promise.allSettled([
        ...changed.map(({ id, recipe_id: oldRecipeId, leftover }) => mealPlanAPI.updateMealPlan(id, { recipe_id: oldRecipeId, leftover })),
        ...created.map(row => mealPlanAPI.deleteMealPlan(row.id)),
    ])));

    const after = await tryReadSlot(slot);
    if (after === null) return unknownOutcome(slot);
    const isBack = before.every(row => after.some(current => sameSlotRows([row], [current])))
        && !after.some(row => row.recipe_id === recipe_id && !before.some(({ id }) => id === row.id));
    const holds = describeSlot(after, recipes, users);
    return isBack
        ? `Couldn't save the meal. ${slotLabel(slot)} is still ${holds}.`
        : `Only part of the change was saved. ${slotLabel(slot)} is now ${holds}. Pick the meal again to finish.`;
};

// Deletes exactly the rows shown. Rows already deleted stay deleted when another fails.
export const clearSlot = async (args: SlotWriteArgs): Promise<ClearSlotResult> => {
    const { slot, users, recipes } = args;
    const checked = await checkSlot(args);
    if (typeof checked === 'string') return { deleted: [], error: checked };

    const results = await Promise.allSettled(checked.map(row => mealPlanAPI.deleteMealPlan(row.id)));
    const isGone = (result: PromiseSettledResult<unknown>) =>
        result.status === 'fulfilled' || (result.reason instanceof APIError && result.reason.status === 404);
    const unsure = checked.filter((_row, i) => !isGone(results[i]));
    // A 404 row was deleted by someone else, so it is not this clear's to undo.
    const deleted = checked.filter((_row, i) => results[i].status === 'fulfilled');
    if (unsure.length === 0) return { deleted, error: null };

    logFailures('clearing a planned meal', failuresOf(results));
    const now = await tryReadSlot(slot);
    if (now === null) return { deleted, error: unknownOutcome(slot) };
    const left = unsure.filter(row => now.some(({ id }) => id === row.id));
    // A delete that got no answer may have worked.
    if (left.length === 0) return { deleted: [...deleted, ...unsure], error: null };
    return {
        deleted,
        error: left.length === checked.length
            ? `Couldn't clear ${slotLabel(slot)}. It is still ${describeSlot(now, recipes, users)}.`
            : `Only part of ${slotLabel(slot)} was cleared. Still planned: ${describeSlot(now, recipes, users)}. Clear it again to finish.`,
    };
};

type RestoreSlotArgs = Omit<SlotWriteArgs, 'shownRows'> & { deleted: MealPlan[] };

// Undoes a clear by adding the deleted rows again, unless the slot was filled since.
// Returns the error to show, or null.
export const restoreSlot = async ({ slot, deleted, users, recipes }: RestoreSlotArgs): Promise<string | null> => {
    const current = await tryReadSlot(slot);
    if (current === null) return `Couldn't undo: ${slotLabel(slot)} is still cleared. Pick the meal again to put it back.`;
    if (current.length > 0) return `Couldn't undo: ${slotLabel(slot)} is now ${describeSlot(current, recipes, users)}.`;

    const failures = failuresOf(await Promise.allSettled(deleted.map(({ recipe_id, user_id, leftover }) =>
        mealPlanAPI.createMealPlan({ date: slot.date, mealOfDay: slot.mealOfDay, recipe_id, user_id, leftover })
    )));
    if (failures.length === 0) return null;
    logFailures('undoing a clear', failures);
    const now = await tryReadSlot(slot);
    if (now === null) return unknownOutcome(slot);
    // A create that got no answer may have worked.
    if (now.length >= deleted.length) return null;
    return `Couldn't undo all of it. ${slotLabel(slot)} is now ${describeSlot(now, recipes, users)}.`;
};
