import { describe, it, expect } from 'vitest';

import { getMealPlan } from '@/components/MealPlanner/_MealPlannerFunctions/DataFunctions';
import { MealPlan } from '@/types/MealPlanTypes';

// The API sends `date` as a 'YYYY-MM-DD' string although MealPlan.date is typed Date.
function wireRow(date: string, mealOfDay = 'Dinner'): MealPlan {
    return { id: 1, date, mealOfDay, recipe_id: 1, user_id: 1, leftover: false } as unknown as MealPlan;
}

describe('getMealPlan', () => {
    // Regression: mixing UTC and local getters put 1 January 2027 (a Friday)
    // on a Saturday in a US time zone.
    it('puts a row on the weekday of its stored calendar date across a year boundary', () => {
        const row = wireRow('2027-01-01');

        expect(getMealPlan([row], 'Friday', 'Dinner')).toBe(row);
        expect(getMealPlan([row], 'Saturday', 'Dinner')).toBeNull();
    });

    it('matches a wire row on its own weekday', () => {
        const row = wireRow('2026-12-13');

        expect(getMealPlan([row], 'Sunday', 'Dinner')).toBe(row);
        expect(getMealPlan([row], 'Monday', 'Dinner')).toBeNull();
    });

    it('matches a UTC-midnight Date row on its calendar weekday', () => {
        const row = { ...wireRow('unused'), date: new Date('2026-09-06T00:00:00Z') } as MealPlan;

        expect(getMealPlan([row], 'Sunday', 'Dinner')).toBe(row);
    });

    it('requires the meal of day to match', () => {
        const row = wireRow('2026-12-13');

        expect(getMealPlan([row], 'Sunday', 'Lunch')).toBeNull();
    });
});
