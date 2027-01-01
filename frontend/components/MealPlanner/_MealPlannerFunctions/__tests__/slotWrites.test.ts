import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mealPlanAPI } from '@/api/mealPlanAPI';
import { clearSlot, replaceSlot, restoreSlot } from '@/components/MealPlanner/_MealPlannerFunctions/slotWrites';
import { slotRows } from '@/lib/mealSlots';
import { createFakeMealPlans, mealRow } from '@/test-utils/fakeMealPlans';
import type { MealPlan, Recipe, User } from '@/types/MealPlanTypes';

vi.mock('@/api/mealPlanAPI', () => ({
    mealPlanAPI: { getSlotMealPlans: vi.fn(), createMealPlan: vi.fn(), updateMealPlan: vi.fn(), deleteMealPlan: vi.fn() },
}));

const users = [{ id: 1, name: 'Sam' }, { id: 2, name: 'Alex' }] as User[];
const recipes = [{ id: 1, title: 'Soup' }, { id: 2, title: 'Tacos' }, { id: 3, title: 'Chili' }] as Recipe[];
const slot = { date: new Date(2026, 0, 5), mealOfDay: 'Dinner' };
const DAY = '2026-01-05';

// Everything around the slot that no write may touch: the same day's other meals, the same
// weekday a week either side, the next day, and the leftover Lunch a Dinner made.
const NEIGHBOURS = [
    mealRow(90, DAY, 'Lunch', 1, 1),
    mealRow(91, DAY, 'Breakfast', 2, 1),
    mealRow(92, '2025-12-29', 'Dinner', 1, 1),
    mealRow(93, '2026-01-12', 'Dinner', 1, 1),
    mealRow(94, '2026-01-06', 'Dinner', 1, 1),
    mealRow(95, '2026-01-07', 'Lunch', 1, 1, true),
];
const SOUP_FOR_BOTH = [mealRow(10, DAY, 'Dinner', 1, 1), mealRow(11, DAY, 'Dinner', 2, 1)];

let server: ReturnType<typeof createFakeMealPlans>;

const serve = (rows: MealPlan[]) => {
    server = createFakeMealPlans([...rows, ...NEIGHBOURS]);
    vi.mocked(mealPlanAPI.getSlotMealPlans).mockImplementation(server.api.getSlotMealPlans);
    vi.mocked(mealPlanAPI.createMealPlan).mockImplementation(server.api.createMealPlan);
    vi.mocked(mealPlanAPI.updateMealPlan).mockImplementation(server.api.updateMealPlan);
    vi.mocked(mealPlanAPI.deleteMealPlan).mockImplementation(server.api.deleteMealPlan);
};
const held = () => slotRows(server.fake.rows, slot);
// 'user:recipe', with '+LO' for a leftover.
const meals = () => held().map(row => `${row.user_id}:${row.recipe_id}${row.leftover ? '+LO' : ''}`).sort();
const pick = (shownRows: MealPlan[], user_id?: number) => replaceSlot({ slot: { ...slot, user_id }, shownRows, users, recipes, recipe_id: 3 });
const clear = (shownRows: MealPlan[]) => clearSlot({ slot, shownRows, users, recipes });

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined); });

afterEach(() => {
    // Whatever a write did, its neighbours are as they were.
    expect(server.fake.rows.filter(row => row.id >= 90 && row.id <= 95)).toEqual(NEIGHBOURS);
    vi.restoreAllMocks();
});

describe('replaceSlot', () => {
    it('leaves exactly the new meal, one row per user', async () => {
        serve(SOUP_FOR_BOTH);
        expect(await pick(SOUP_FOR_BOTH)).toEqual({ saved: true, notice: null });
        expect(meals()).toEqual(['1:3', '2:3']);
    });

    it('fills an empty slot with one POST per user', async () => {
        serve([]);
        expect(await pick([])).toEqual({ saved: true, notice: null });
        expect(server.fake.writes.map(({ method }) => method)).toEqual(['POST', 'POST']);
        expect(meals()).toEqual(['1:3', '2:3']);
    });

    // The order of the writes: no gap, and nothing deleted until the new meal is everywhere.
    it('never empties the slot on the way, and deletes a row only once it holds the new meal', async () => {
        const stacked = [...SOUP_FOR_BOTH, mealRow(12, DAY, 'Dinner', 1, 2)];
        serve(stacked);
        server.fake.onWrite = write => {
            for (const user of users) expect(held().some(row => row.user_id === user.id)).toBe(true);
            if (write.method === 'DELETE') expect(new Set(held().map(row => row.recipe_id))).toEqual(new Set([3]));
            return 'ok';
        };
        expect(await pick(stacked)).toEqual({ saved: true, notice: null });
        expect(server.fake.writes.map(({ method }) => method)).toEqual(['PUT', 'PUT', 'PUT', 'DELETE']);
        // The newest row of each user stays.
        expect(held().map(row => row.id).sort()).toEqual([11, 12]);
    });

    it('collapses a slot stacked before F36 to the new meal', async () => {
        const stacked = [...SOUP_FOR_BOTH, mealRow(12, DAY, 'Dinner', 1, 2), mealRow(13, DAY, 'Dinner', 2, 2)];
        serve(stacked);
        await pick(stacked);
        expect(meals()).toEqual(['1:3', '2:3']);
    });

    it('replaces a leftover with a fresh meal and adds the user who had none', async () => {
        const leftover = [mealRow(10, DAY, 'Dinner', 1, 1, true)];
        serve(leftover);
        await pick(leftover);
        expect(meals()).toEqual(['1:3', '2:3']);
    });

    it("replaces only that user's row on a single-user pick", async () => {
        serve(SOUP_FOR_BOTH);
        expect(await pick([SOUP_FOR_BOTH[1]], 2)).toEqual({ saved: true, notice: null });
        expect(meals()).toEqual(['1:1', '2:3']);
        expect(server.fake.writes).toEqual([{ method: 'PUT', id: 11, recipe_id: 3 }]);
    });

    it("adds only that user's row when they had none", async () => {
        serve([SOUP_FOR_BOTH[0]]);
        expect(await pick([], 2)).toEqual({ saved: true, notice: null });
        expect(meals()).toEqual(['1:1', '2:3']);
    });

    it("is not stopped by a change to another person's meal, and keeps that change", async () => {
        serve([mealRow(10, DAY, 'Dinner', 1, 2), SOUP_FOR_BOTH[1]]);
        expect(await pick([SOUP_FOR_BOTH[1]], 2)).toEqual({ saved: true, notice: null });
        expect(meals()).toEqual(['1:2', '2:3']);
    });

    it("stops when that person's own meal changed, and names the person", async () => {
        serve([SOUP_FOR_BOTH[0], mealRow(11, DAY, 'Dinner', 2, 2)]);
        expect(await pick([SOUP_FOR_BOTH[1]], 2)).toEqual({
            saved: false,
            error: 'Mon 1/5 Dinner for Alex was changed on another device, so it was left as it is. It is now Tacos.',
        });
    });

    it('gives everyone one of the separate meals, a leftover staying a leftover', async () => {
        const separate = [mealRow(10, DAY, 'Dinner', 1, 1, true), mealRow(11, DAY, 'Dinner', 2, 2)];
        serve(separate);
        const result = await replaceSlot({ slot, shownRows: separate, users, recipes, recipe_id: 1, leftover: true });
        expect(result).toEqual({ saved: true, notice: null });
        expect(meals()).toEqual(['1:1+LO', '2:1+LO']);
    });

    it('puts separate meals back when sharing a leftover fails for one person', async () => {
        const separate = [mealRow(10, DAY, 'Dinner', 1, 2), mealRow(11, DAY, 'Dinner', 2, 1)];
        serve(separate);
        server.fake.onWrite = write => (write.id === 11 ? 'refuse' : 'ok');
        const result = await replaceSlot({ slot, shownRows: separate, users, recipes, recipe_id: 1, leftover: true });
        expect(result.saved).toBe(false);
        expect(held()).toEqual(separate);
    });

    it('puts the old meal back when one user cannot be saved', async () => {
        const mixed = [mealRow(10, DAY, 'Dinner', 1, 1, true), mealRow(11, DAY, 'Dinner', 2, 2)];
        serve(mixed);
        server.fake.onWrite = write => (write.id === 11 ? 'refuse' : 'ok');
        expect(await pick(mixed)).toEqual({
            saved: false,
            error: "Couldn't save the meal. Mon 1/5 Dinner is still Soup (leftovers) for Sam, Tacos for Alex.",
        });
        expect(held()).toEqual(mixed);
    });

    it('empties the slot again when filling it fails for one user', async () => {
        serve([]);
        server.fake.onWrite = write => (write.user_id === 2 ? 'refuse' : 'ok');
        expect(await pick([])).toEqual({ saved: false, error: "Couldn't save the meal. Mon 1/5 Dinner is still empty." });
        expect(meals()).toEqual([]);
    });

    it('says what the slot holds when the old meal cannot be put back either', async () => {
        serve(SOUP_FOR_BOTH);
        let sent = 0;
        server.fake.onWrite = () => (++sent === 1 ? 'ok' : 'refuse');
        expect(await pick(SOUP_FOR_BOTH)).toEqual({
            saved: false,
            error: 'Only part of the change was saved. Mon 1/5 Dinner is now Chili for Sam, Soup for Alex. Pick the meal again to finish.',
        });
        expect(meals()).toEqual(['1:3', '2:1']);
        // The next pick finishes it.
        server.fake.onWrite = () => 'ok';
        expect(await pick(held())).toEqual({ saved: true, notice: null });
        expect(meals()).toEqual(['1:3', '2:3']);
    });

    it('counts a save whose answers were lost as saved', async () => {
        serve(SOUP_FOR_BOTH);
        server.fake.onWrite = () => 'lose';
        expect(await pick(SOUP_FOR_BOTH)).toEqual({ saved: true, notice: null });
        expect(server.fake.writes).toHaveLength(2);
        expect(meals()).toEqual(['1:3', '2:3']);
    });

    it('does not claim to know the slot when the connection stays down', async () => {
        serve(SOUP_FOR_BOTH);
        server.fake.onWrite = () => {
            server.fake.onRead = () => { throw new TypeError('Failed to fetch'); };
            return 'refuse';
        };
        expect(await pick(SOUP_FOR_BOTH)).toEqual({
            saved: false,
            error: 'Lost the connection while changing Mon 1/5 Dinner. Check what it holds before trying again.',
        });
    });

    it('still saves the meal when a surplus row cannot be deleted: the duplicate holds the same recipe', async () => {
        const stacked = [mealRow(9, DAY, 'Dinner', 1, 2), ...SOUP_FOR_BOTH];
        serve(stacked);
        server.fake.onWrite = write => (write.method === 'DELETE' ? 'refuse' : 'ok');
        expect(await pick(stacked)).toEqual({ saved: true, notice: null });
        expect(meals()).toEqual(['1:3', '1:3', '2:3']);
    });

    it.each([
        { name: 'swapped', now: [mealRow(10, DAY, 'Dinner', 1, 2), mealRow(11, DAY, 'Dinner', 2, 2)], holds: 'Tacos' },
        { name: 'cleared', now: [], holds: 'empty' },
    ])('writes nothing to a slot another device has $name', async ({ now, holds }) => {
        serve(now);
        expect(await pick(SOUP_FOR_BOTH)).toEqual({
            saved: false,
            error: `Mon 1/5 Dinner was changed on another device, so it was left as it is. It is now ${holds}.`,
        });
        expect(server.fake.writes).toEqual([]);
    });

    it('writes nothing when the slot cannot be read first', async () => {
        serve(SOUP_FOR_BOTH);
        server.fake.onRead = () => { throw new TypeError('Failed to fetch'); };
        expect(await pick(SOUP_FOR_BOTH)).toMatchObject({ saved: false, error: expect.stringContaining('was not changed') });
        expect(server.fake.writes).toEqual([]);
    });

    it('warns when another device filled the same empty slot at the same moment', async () => {
        serve([]);
        server.fake.onWrite = () => {
            if (!server.fake.rows.some(row => row.id === 50)) server.fake.rows.push(mealRow(50, DAY, 'Dinner', 1, 2));
            return 'ok';
        };
        expect(await pick([])).toEqual({
            saved: true,
            notice: 'Mon 1/5 Dinner was changed on another device at the same time. It is now Tacos for Sam, Chili for Sam and Alex. Pick the meal again to keep only that one.',
        });
    });

    it('warns when another device cleared the slot at the same moment', async () => {
        serve(SOUP_FOR_BOTH);
        let reads = 0;
        server.fake.onRead = () => { if (++reads === 2) server.fake.rows = server.fake.rows.filter(row => row.id >= 90); };
        expect(await pick(SOUP_FOR_BOTH)).toEqual({
            saved: true,
            notice: 'Mon 1/5 Dinner was changed on another device at the same time. It is now empty. Pick the meal again if you still want it.',
        });
    });
});

describe('clearSlot', () => {
    it("deletes every user's row of the slot and nothing else", async () => {
        const rows = [...SOUP_FOR_BOTH, mealRow(12, DAY, 'Dinner', 1, 2)];
        serve(rows);
        expect(await clear(rows)).toEqual({ deleted: rows, error: null, left: [] });
        expect(server.fake.writes).toEqual([10, 11, 12].map(id => ({ method: 'DELETE', id })));
        expect(meals()).toEqual([]);
    });

    it('deletes nothing when another device has swapped the meal since it was shown', async () => {
        serve([mealRow(10, DAY, 'Dinner', 1, 2), mealRow(11, DAY, 'Dinner', 2, 2)]);
        expect(await clear(SOUP_FOR_BOTH)).toEqual({
            deleted: [],
            left: null,
            error: 'Mon 1/5 Dinner was changed on another device, so it was left as it is. It is now Tacos.',
        });
        expect(server.fake.writes).toEqual([]);
    });

    it('says what is still planned when one row cannot be deleted', async () => {
        serve(SOUP_FOR_BOTH);
        server.fake.onWrite = write => (write.id === 11 ? 'refuse' : 'ok');
        expect(await clear(SOUP_FOR_BOTH)).toEqual({
            deleted: [SOUP_FOR_BOTH[0]],
            left: [SOUP_FOR_BOTH[1]],
            error: 'Only part of Mon 1/5 Dinner was cleared. Still planned: Soup for Alex. Clear it again to finish.',
        });
    });

    it('says the meal is still there when nothing could be deleted', async () => {
        serve(SOUP_FOR_BOTH);
        server.fake.onWrite = () => 'refuse';
        expect(await clear(SOUP_FOR_BOTH)).toEqual({
            deleted: [], left: SOUP_FOR_BOTH, error: "Couldn't clear Mon 1/5 Dinner. It is still Soup.",
        });
    });

    it('counts a delete whose answer was lost as deleted, so Undo adds it back', async () => {
        serve(SOUP_FOR_BOTH);
        server.fake.onWrite = write => (write.id === 11 ? 'lose' : 'ok');
        expect(await clear(SOUP_FOR_BOTH)).toEqual({ deleted: SOUP_FOR_BOTH, error: null, left: [] });
    });

    it('leaves a row deleted by another device in between out of the Undo', async () => {
        serve(SOUP_FOR_BOTH);
        server.fake.onWrite = write => {
            if (write.id === 10) server.fake.rows = server.fake.rows.filter(row => row.id !== 11);
            return 'ok';
        };
        expect(await clear(SOUP_FOR_BOTH)).toEqual({ deleted: [SOUP_FOR_BOTH[0]], error: null, left: [] });
    });
});

it('hands Undo the meal the server deleted, not the one it read, when another device swapped it in between', async () => {
    serve(SOUP_FOR_BOTH);
    server.fake.onWrite = () => {
        server.fake.rows = server.fake.rows.map(row => (row.id === 10 ? { ...row, recipe_id: 2 } : row));
        return 'ok';
    };
    expect((await clear(SOUP_FOR_BOTH)).deleted.map(row => row.recipe_id)).toEqual([2, 1]);
});

describe('restoreSlot', () => {
    const undo = (deleted: MealPlan[]) => restoreSlot({ slot, deleted, users, recipes });

    const DONE = { error: null, canRetry: false };
    const STACKED = [
        mealRow(14, DAY, 'Dinner', 1, 2), mealRow(10, DAY, 'Dinner', 1, 1), mealRow(11, DAY, 'Dinner', 2, 1), mealRow(15, DAY, 'Dinner', 2, 2),
    ];

    it('adds back every deleted row, leftovers included', async () => {
        serve([]);
        expect(await undo([mealRow(10, DAY, 'Dinner', 1, 1, true), mealRow(11, DAY, 'Dinner', 2, 2)])).toEqual(DONE);
        expect(meals()).toEqual(['1:1+LO', '2:2']);
    });

    it('adds a stacked slot back oldest first, each row only after the one before is saved', async () => {
        serve([]);
        const create = server.api.createMealPlan;
        let inFlight = 0;
        vi.mocked(mealPlanAPI.createMealPlan).mockImplementation(async plan => {
            expect(++inFlight).toBe(1);
            await Promise.resolve();
            const row = await create(plan);
            inFlight--;
            return row;
        });
        expect(await undo(STACKED)).toEqual(DONE);
        expect(held().map(row => [row.user_id, row.recipe_id])).toEqual([[1, 1], [2, 1], [1, 2], [2, 2]]);
    });

    it('goes on after a row that fails, so the last pick still comes back', async () => {
        serve([]);
        let sent = 0;
        server.fake.onWrite = () => (++sent === 1 ? 'refuse' : 'ok');
        expect(await undo(STACKED)).toEqual({
            error: "Couldn't undo all of it. Mon 1/5 Dinner is now Soup for Alex, Tacos for Sam and Alex. Pick the meal you want.",
            canRetry: false,
        });
        expect(held().map(row => [row.user_id, row.recipe_id])).toEqual([[2, 1], [1, 2], [2, 2]]);
    });

    it('adds nothing to a slot that was filled since', async () => {
        serve([mealRow(20, DAY, 'Dinner', 1, 2), mealRow(21, DAY, 'Dinner', 2, 2)]);
        expect(await undo(SOUP_FOR_BOTH)).toEqual({ error: "Couldn't undo: Mon 1/5 Dinner is now Tacos.", canRetry: false });
        expect(server.fake.writes).toEqual([]);
    });

    it('warns when another device filled the slot at the same moment', async () => {
        serve([]);
        server.fake.onWrite = () => {
            if (!server.fake.rows.some(row => row.id === 50)) server.fake.rows.push(mealRow(50, DAY, 'Dinner', 1, 2));
            return 'ok';
        };
        expect(await undo(SOUP_FOR_BOTH)).toEqual({
            error: 'Mon 1/5 Dinner was changed on another device at the same time. It is now Tacos for Sam, Soup for Sam and Alex. Pick the meal you want.',
            canRetry: false,
        });
    });

    it('can be tried again after a read that failed, and claims nothing about the slot', async () => {
        serve([]);
        server.fake.onRead = () => { throw new TypeError('Failed to fetch'); };
        expect(await undo(SOUP_FOR_BOTH)).toEqual({
            error: "Couldn't reach the planner to put Mon 1/5 Dinner back. Try Undo again.", canRetry: true,
        });
        expect(server.fake.writes).toEqual([]);
    });

    it('does not claim nothing came back when a second try cannot read what the first one added', async () => {
        serve([]);
        server.fake.onWrite = write => {
            server.fake.onRead = () => { throw new TypeError('Failed to fetch'); };
            return write.user_id === 1 ? 'ok' : 'refuse';
        };
        expect(await undo(SOUP_FOR_BOTH)).toMatchObject({ canRetry: true });
        expect(meals()).toEqual(['1:1']);
        const sent = server.fake.writes.length;

        expect(await undo(SOUP_FOR_BOTH)).toEqual({
            error: "Couldn't reach the planner to put Mon 1/5 Dinner back. Try Undo again.", canRetry: true,
        });
        expect(server.fake.writes).toHaveLength(sent);
    });

    it('can be tried again when nothing could be added', async () => {
        serve([]);
        server.fake.onWrite = () => 'refuse';
        expect(await undo(SOUP_FOR_BOTH)).toEqual({ error: "Couldn't undo. Mon 1/5 Dinner is still empty.", canRetry: true });
    });

    it('counts lost answers as done, also when only a second try can see it', async () => {
        serve([]);
        server.fake.onWrite = () => {
            server.fake.onRead = () => { throw new TypeError('Failed to fetch'); };
            return 'lose';
        };
        expect(await undo(SOUP_FOR_BOTH)).toEqual({
            error: 'Lost the connection while putting Mon 1/5 Dinner back. Try Undo again to check it.', canRetry: true,
        });
        server.fake.onRead = () => {};
        expect(await undo(SOUP_FOR_BOTH)).toEqual(DONE);
        expect(meals()).toEqual(['1:1', '2:1']);
    });
});

describe("one person's part of a split slot", () => {
    const alexSlot = { ...slot, user_id: 2 };
    const separate = [mealRow(10, DAY, 'Dinner', 1, 1), mealRow(11, DAY, 'Dinner', 2, 2)];

    it("clears and restores only that person's meal, beside the other one", async () => {
        serve(separate);
        const cleared = await clearSlot({ slot: alexSlot, shownRows: [separate[1]], users, recipes });
        expect(cleared).toEqual({ deleted: [separate[1]], error: null, left: [] });
        expect(meals()).toEqual(['1:1']);

        expect(await restoreSlot({ slot: alexSlot, deleted: cleared.deleted, users, recipes })).toEqual({ error: null, canRetry: false });
        expect(meals()).toEqual(['1:1', '2:2']);
    });

    it('says whose meal could not be cleared', async () => {
        serve(separate);
        server.fake.onWrite = () => 'refuse';
        const { error } = await clearSlot({ slot: alexSlot, shownRows: [separate[1]], users, recipes });
        expect(error).toBe("Couldn't clear Mon 1/5 Dinner for Alex. It is still Tacos.");
    });
});
