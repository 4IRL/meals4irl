import dayjs from 'dayjs';

import type { MealPlan, MealPlanCellSelection, Recipe, User } from '@/types/MealPlanTypes';
import { toDateKey } from '@/lib/weeks';

// A planner slot is one date + mealOfDay; it holds one row per user. A slot with a `user_id` is
// that person's part of it.

// The API's 'YYYY-MM-DD' is a calendar date, so it is compared as text. A Date is
// read in UTC, as getMealPlan does.
const planDateKey = (plan: MealPlan): string => {
    const date: unknown = plan.date;
    return typeof date === 'string' ? date.slice(0, 10) : plan.date.toISOString().slice(0, 10);
};

// Every row of exactly this date and meal: all users', or one person's.
export const slotRows = (plans: MealPlan[], slot: MealPlanCellSelection): MealPlan[] => {
    const dateKey = toDateKey(slot.date);
    return plans.filter(plan => plan.mealOfDay === slot.mealOfDay && planDateKey(plan) === dateKey
        && (slot.user_id === undefined || plan.user_id === slot.user_id));
};

// The users a slot is for: everyone, or the one person.
export const slotUsers = (slot: MealPlanCellSelection, users: User[]): User[] =>
    slot.user_id === undefined ? users : users.filter(user => user.id === slot.user_id);

// Names a whole slot, whoever it is for.
export const slotKey = ({ date, mealOfDay }: MealPlanCellSelection): string => `${toDateKey(date)} ${mealOfDay}`;

// What one or more people eat in a slot.
export type SlotMeal = { recipe_id: number; leftover: boolean; userIds: number[] };

// The different meals in a slot; a leftover is not the same meal as its recipe cooked fresh.
export const slotMeals = (rows: MealPlan[]): SlotMeal[] => {
    const meals: SlotMeal[] = [];
    for (const { recipe_id, leftover, user_id } of rows) {
        const meal = meals.find(other => other.recipe_id === recipe_id && other.leftover === leftover);
        if (!meal) meals.push({ recipe_id, leftover, userIds: [user_id] });
        else if (!meal.userIds.includes(user_id)) meal.userIds.push(user_id);
    }
    return meals;
};

export const everyoneHasIt = (meal: SlotMeal, users: User[]): boolean => users.every(user => meal.userIds.includes(user.id));

// "Chili" or "Chili (leftovers)".
export const mealTitle = ({ recipe_id, leftover }: SlotMeal, recipes: Recipe[]): string => {
    const title = recipes.find(recipe => recipe.id === recipe_id)?.title ?? `recipe ${recipe_id}`;
    return leftover ? `${title} (leftovers)` : title;
};

// One box of a planner cell; `person` is left out when everyone shares the meal.
export type SlotBox = { person?: User; plan: MealPlan | null };

// A slot's boxes: one for everyone, or one per user when `split` asks for it or their meals
// differ, someone without a meal included. A user with stacked rows (before F36) shows the oldest.
export const slotBoxes = (rows: MealPlan[], users: User[], split: boolean): SlotBox[] => {
    const boxes = users.map(person => ({ person, plan: rows.find(row => row.user_id === person.id) ?? null }));
    const meals = slotMeals(boxes.flatMap(({ plan }) => plan ?? []));
    const differ = meals.length > 1 || (meals.length === 1 && !everyoneHasIt(meals[0], users));
    return users.length > 1 && (split || differ) ? boxes : [{ plan: rows[0] ?? null }];
};

// The same meals for the same users, whatever the row ids: rows added back get new ones.
export const sameMeals = (rows: MealPlan[], others: MealPlan[]): boolean => {
    const keys = (plans: MealPlan[]) => plans.map(row => `${row.user_id}:${row.recipe_id}:${row.leftover}`).sort().join();
    return keys(rows) === keys(others);
};

// The same rows holding the same meals, in any order.
export const sameSlotRows = (rows: MealPlan[], others: MealPlan[]): boolean => {
    const key = (row: MealPlan) => `${row.id}:${row.user_id}:${row.recipe_id}:${row.leftover}`;
    const keys = new Set(rows.map(key));
    return rows.length === others.length && others.every(row => keys.has(key(row)));
};

// "Mon 1/5 Dinner", or "Mon 1/5 Dinner for Sam": dated, so a message still names the right slot on
// another week.
export const slotLabel = (slot: MealPlanCellSelection, users: User[]): string => {
    const label = `${dayjs(slot.date).format('ddd M/D')} ${slot.mealOfDay}`;
    if (slot.user_id === undefined) return label;
    return `${label} for ${users.find(user => user.id === slot.user_id)?.name ?? `user ${slot.user_id}`}`;
};

// "Chili", or "Chili for Sam, Fish Tacos for Alex" when the rows differ; "empty" for none.
export const describeSlot = (rows: MealPlan[], recipes: Recipe[], users: User[]): string => {
    if (rows.length === 0) return 'empty';
    const meals = slotMeals(rows);
    if (meals.length === 1 && everyoneHasIt(meals[0], users)) return mealTitle(meals[0], recipes);
    const nameOf = (id: number) => users.find(user => user.id === id)?.name ?? `user ${id}`;
    return meals.map(meal => `${mealTitle(meal, recipes)} for ${meal.userIds.map(nameOf).join(' and ')}`).join(', ');
};
