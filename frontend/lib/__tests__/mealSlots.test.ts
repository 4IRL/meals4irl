import { describe, expect, it } from 'vitest';

import { describeSlot, sameSlotRows, slotBoxes, slotLabel, slotRows } from '@/lib/mealSlots';
import { mealRow } from '@/test-utils/fakeMealPlans';
import type { MealPlan, Recipe, User } from '@/types/MealPlanTypes';

const users = [{ id: 1, name: 'Sam' }, { id: 2, name: 'Alex' }] as User[];
const recipes = [{ id: 1, title: 'Soup' }, { id: 2, title: 'Tacos' }] as Recipe[];
const slot = { date: new Date(2026, 0, 5), mealOfDay: 'Dinner' };

describe('slotRows', () => {
    it('keeps every user of the exact date and meal, not the same weekday of another week', () => {
        const mine = [mealRow(1, '2026-01-05', 'Dinner', 1, 1), mealRow(2, '2026-01-05', 'Dinner', 2, 1)];
        const others = [
            mealRow(3, '2026-01-12', 'Dinner', 1, 1),
            mealRow(4, '2026-01-05', 'Lunch', 1, 1),
            mealRow(5, '2026-01-04', 'Dinner', 1, 1),
        ];
        expect(slotRows([...mine, ...others], slot)).toEqual(mine);
    });

    it('finds a row on its stored date across a year boundary', () => {
        const row = mealRow(1, '2027-01-01', 'Dinner', 1, 1);
        expect(slotRows([row], { date: new Date(2027, 0, 1), mealOfDay: 'Dinner' })).toEqual([row]);
        expect(slotRows([row], { date: new Date(2027, 0, 2), mealOfDay: 'Dinner' })).toEqual([]);
    });

    it("keeps one person's rows when the slot names a user", () => {
        const rows = [mealRow(1, '2026-01-05', 'Dinner', 1, 1), mealRow(2, '2026-01-05', 'Dinner', 2, 1)];
        expect(slotRows(rows, { ...slot, user_id: 2 })).toEqual([rows[1]]);
    });

    it('reads a Date in UTC, like the grid', () => {
        const row = { ...mealRow(1, '', 'Dinner', 1, 1), date: new Date('2026-01-05T00:00:00Z') } as MealPlan;
        expect(slotRows([row], slot)).toEqual([row]);
    });
});

describe('sameSlotRows', () => {
    const row = mealRow(1, '2026-01-05', 'Dinner', 1, 1);
    const second = mealRow(2, '2026-01-05', 'Dinner', 2, 1);

    it('ignores the order', () => expect(sameSlotRows([row, second], [second, row])).toBe(true));
    it.each([
        ['another recipe', [{ ...row, recipe_id: 2 }]],
        ['a leftover', [{ ...row, leftover: true }]],
        ['another row', [{ ...row, id: 9 }]],
        ['a row more', [row, second]],
        ['no row', []],
    ])('tells %s apart', (_name, rows) => expect(sameSlotRows([row], rows)).toBe(false));
});

describe('describeSlot', () => {
    const describeRows = (...rows: MealPlan[]) => describeSlot(rows, recipes, users);
    const row = (user_id: number, recipe_id: number, leftover = false) => mealRow(1, '2026-01-05', 'Dinner', user_id, recipe_id, leftover);

    it('names the meal alone when everyone has it', () => expect(describeRows(row(1, 1), row(2, 1))).toBe('Soup'));
    it('names who has what when the rows differ', () =>
        expect(describeRows(row(1, 1, true), row(2, 2))).toBe('Soup (leftovers) for Sam, Tacos for Alex'));
    it('names who has it when someone has nothing', () => expect(describeRows(row(2, 1))).toBe('Soup for Alex'));
    it('survives a recipe and a user that are not loaded', () => expect(describeRows(row(7, 9))).toBe('recipe 9 for user 7'));
    it('says empty', () => expect(describeRows()).toBe('empty'));
});

it('labels a slot with its date, and the person it is for', () => {
    expect(slotLabel(slot, users)).toBe('Mon 1/5 Dinner');
    expect(slotLabel({ ...slot, user_id: 2 }, users)).toBe('Mon 1/5 Dinner for Alex');
});

describe('slotBoxes', () => {
    const row = (id: number, user_id: number, recipe_id: number, leftover = false) => mealRow(id, '2026-01-05', 'Dinner', user_id, recipe_id, leftover);
    // 'Sam:1' per box, 'everyone:…' for a shared one.
    const boxes = (rows: MealPlan[], split = false, people = users) =>
        slotBoxes(rows, people, split).map(({ person, plan }) => `${person?.name ?? 'everyone'}:${plan?.id ?? '-'}`);

    it.each([
        ['an empty slot', [], ['everyone:-']],
        ['one meal for everyone', [row(1, 1, 1), row(2, 2, 1)], ['everyone:1']],
        ['two meals', [row(2, 2, 2), row(1, 1, 1)], ['Sam:1', 'Alex:2']],
        ['a leftover beside the same recipe fresh', [row(1, 1, 1, true), row(2, 2, 1)], ['Sam:1', 'Alex:2']],
        ['someone without a meal', [row(2, 2, 1)], ['Sam:-', 'Alex:2']],
        ['the same stacked rows for everyone', [row(1, 1, 1), row(2, 2, 1), row(3, 1, 2), row(4, 2, 2)], ['everyone:1']],
    ])('shows %s', (_name, rows, expected) => expect(boxes(rows)).toEqual(expected));

    it('has a box per person when asked to split, whatever the slot holds', () => {
        expect(boxes([], true)).toEqual(['Sam:-', 'Alex:-']);
        expect(boxes([row(1, 1, 1), row(2, 2, 1)], true)).toEqual(['Sam:1', 'Alex:2']);
    });

    it('gives each of three people a box when two share a meal', () => {
        const three = [...users, { id: 3, name: 'Kim' }] as User[];
        expect(boxes([row(1, 1, 1), row(2, 2, 1), row(3, 3, 2)], false, three)).toEqual(['Sam:1', 'Alex:2', 'Kim:3']);
    });

    it('never splits with one user or none loaded', () => {
        expect(boxes([row(1, 1, 1)], true, [users[0]])).toEqual(['everyone:1']);
        expect(boxes([row(1, 1, 1), row(2, 2, 2)], false, [])).toEqual(['everyone:1']);
    });
});
