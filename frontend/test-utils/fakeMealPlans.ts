import { APIError } from '@/api/baseAPI';
import { slotRows } from '@/lib/mealSlots';
import { addDays, toDateKey } from '@/lib/weeks';
import type { MealPlan, MealPlanCreate } from '@/types/MealPlanTypes';

export type MealPlanWrite = { method: 'POST' | 'PUT' | 'DELETE'; id?: number; user_id?: number; recipe_id?: number };
// 'refuse' fails before the write; 'lose' does the write, then loses the answer.
type Outcome = 'ok' | 'refuse' | 'lose';

// A stored row as the API sends it: the date is a 'YYYY-MM-DD' string.
export const mealRow = (id: number, date: string, mealOfDay: string, user_id: number, recipe_id: number, leftover = false): MealPlan =>
    ({ id, date, mealOfDay, user_id, recipe_id, leftover }) as unknown as MealPlan;

// For suites that mock createMealPlan one call at a time: getSlotMealPlans answering with the
// rows posted so far, in a slot that started empty.
export const slotOfCreates = (calls: () => MealPlanCreate[]) => async (date: Date, mealOfDay: string): Promise<MealPlan[]> =>
    slotRows(calls().map((plan, i) => mealRow(i + 1, toDateKey(plan.date), plan.mealOfDay, plan.user_id!, plan.recipe_id, plan.leftover)), { date, mealOfDay });

// An in-memory stand-in for mealPlanAPI that keeps its rows between calls, so a test checks
// what the slot ends up holding and not only which requests were sent.
export const createFakeMealPlans = (initial: MealPlan[] = []) => {
    const fake = {
        rows: [...initial],
        writes: [] as MealPlanWrite[],
        // Decides each write; may also change `rows` first, as another device would.
        onWrite: (() => 'ok') as (write: MealPlanWrite) => Outcome,
        // Runs before each read; throw to fail it.
        onRead: () => {},
    };
    let nextId = Math.max(0, ...initial.map(row => row.id)) + 1;

    const write = async <T,>(request: MealPlanWrite, apply: () => T): Promise<T> => {
        fake.writes.push(request);
        const outcome = fake.onWrite(request);
        if (outcome === 'refuse') throw new Error('refused');
        const result = apply();
        if (outcome === 'lose') throw new TypeError('Failed to fetch');
        return result;
    };
    const find = (id: number): MealPlan => {
        const row = fake.rows.find(candidate => candidate.id === id);
        if (!row) throw new APIError('Meal plan not found.', 404);
        return row;
    };

    const api = {
        getMealPlansDateBounded: async (start: Date): Promise<MealPlan[]> => {
            fake.onRead();
            const days = Array.from({ length: 7 }, (_, i) => toDateKey(addDays(start, i)));
            return fake.rows.filter(row => days.includes(String(row.date)));
        },
        getSlotMealPlans: async (date: Date, mealOfDay: string): Promise<MealPlan[]> => {
            fake.onRead();
            return slotRows(fake.rows, { date, mealOfDay });
        },
        createMealPlan: (plan: MealPlanCreate) => write({ method: 'POST', user_id: plan.user_id, recipe_id: plan.recipe_id }, () => {
            const row = mealRow(nextId++, toDateKey(plan.date), plan.mealOfDay, plan.user_id!, plan.recipe_id, plan.leftover);
            fake.rows = [...fake.rows, row];
            return row;
        }),
        updateMealPlan: (id: number, change: Partial<MealPlan>) => write({ method: 'PUT', id, recipe_id: change.recipe_id }, () => {
            const row = { ...find(id), ...change };
            fake.rows = fake.rows.map(current => (current.id === id ? row : current));
            return row;
        }),
        deleteMealPlan: (id: number) => write({ method: 'DELETE', id }, () => {
            const row = find(id);
            fake.rows = fake.rows.filter(current => current.id !== id);
            return row;
        }),
    };
    return { fake, api };
};
