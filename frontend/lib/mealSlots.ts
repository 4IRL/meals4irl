import dayjs from 'dayjs';

import type { MealPlan, MealPlanCellSelection, Recipe, User } from '@/types/MealPlanTypes';
import { toDateKey } from '@/lib/weeks';

// A planner slot is one date + mealOfDay; it holds one row per user.

// The API's 'YYYY-MM-DD' is a calendar date, so it is compared as text. A Date is
// read in UTC, as getMealPlan does.
const planDateKey = (plan: MealPlan): string => {
    const date: unknown = plan.date;
    return typeof date === 'string' ? date.slice(0, 10) : plan.date.toISOString().slice(0, 10);
};

// Every row of exactly this date and meal, all users.
export const slotRows = (plans: MealPlan[], slot: MealPlanCellSelection): MealPlan[] => {
    const dateKey = toDateKey(slot.date);
    return plans.filter(plan => plan.mealOfDay === slot.mealOfDay && planDateKey(plan) === dateKey);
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

// "Mon 1/5 Dinner": dated, so a message still names the right slot on another week.
export const slotLabel = (slot: MealPlanCellSelection): string => `${dayjs(slot.date).format('ddd M/D')} ${slot.mealOfDay}`;

// "Chili", or "Chili for Sam, Fish Tacos for Alex" when the rows differ; "empty" for none.
export const describeSlot = (rows: MealPlan[], recipes: Recipe[], users: User[]): string => {
    if (rows.length === 0) return 'empty';
    const userIdsByMeal = new Map<string, Set<number>>();
    for (const row of rows) {
        const title = recipes.find(recipe => recipe.id === row.recipe_id)?.title ?? `recipe ${row.recipe_id}`;
        const meal = row.leftover ? `${title} (leftovers)` : title;
        userIdsByMeal.set(meal, (userIdsByMeal.get(meal) ?? new Set()).add(row.user_id));
    }
    const everyoneHasIt = users.every(user => rows.some(row => row.user_id === user.id));
    if (userIdsByMeal.size === 1 && everyoneHasIt) return [...userIdsByMeal.keys()][0];
    const nameOf = (id: number) => users.find(user => user.id === id)?.name ?? `user ${id}`;
    return [...userIdsByMeal].map(([meal, ids]) => `${meal} for ${[...ids].map(nameOf).join(' and ')}`).join(', ');
};
