import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';

import { APIError } from '@/api/baseAPI';
import { dailyNoteAPI } from '@/api/dailyNoteAPI';
import { mealPlanAPI } from '@/api/mealPlanAPI';
import MealPlanner from '@/components/MealPlanner/_MealPlanner';
import { usePlannerWeek } from '@/hooks/usePlannerWeek';
import { isModalDialogOpen } from '@/lib/openDialog';
import { addDays, startOfWeek, toDateKey } from '@/lib/weeks';
import type { DailyNote, DailyNoteSet } from '@/types/MealPlanTypes';

vi.mock('@/api/mealPlanAPI', () => ({ mealPlanAPI: { getMealPlansDateBounded: vi.fn(), getSlotMealPlans: vi.fn() } }));
vi.mock('@/api/dailyNoteAPI', () => ({
    dailyNoteAPI: { getDailyNotes: vi.fn(), getDailyNoteByDay: vi.fn(), setDailyNote: vi.fn() },
}));
vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipes: vi.fn().mockResolvedValue([]), getRecipe: vi.fn() } }));
vi.mock('@/api/groceryAPI', () => ({ groceryAPI: { generateGroceryList: vi.fn() } }));

const SUNDAY = startOfWeek(new Date());
const key = (offset: number) => toDateKey(addDays(SUNDAY, offset));

// The backend's rule for PUT /daily_note/by_day/{day}, over notes kept between calls.
let stored: Map<string, string>;
let sent: DailyNoteSet[];
// 'refuse' fails before the write; 'lose' does it, then loses the answer.
let outcome: 'ok' | 'refuse' | 'lose';
let readFails: boolean;

const row = (day: string): DailyNote | null => {
    const notes = stored.get(day);
    return notes === undefined ? null : { id: 1, day, notes };
};
const read = () => { if (readFails) throw new TypeError('Failed to fetch'); };

const dayCell = (offset: number) =>
    screen.getByRole('button', { name: new RegExp(`^${dayjs(addDays(SUNDAY, offset)).format('dddd M/D')}, `) });
const field = () => screen.getByRole('textbox');
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const dialog = () => screen.queryByRole('dialog');

const Planner = () => <MealPlanner users={[]} recipeKinds={[]} week={usePlannerWeek()} />;
const renderPlanner = async (notes: Record<number, string> = {}) => {
    stored = new Map(Object.entries(notes).map(([offset, text]) => [key(Number(offset)), text]));
    render(<Planner />);
    await screen.findAllByText('Add Meal');
};
const openNote = async (offset: number) => {
    await userEvent.click(dayCell(offset));
    await screen.findByRole('textbox');
};
const type = async (text: string) => {
    await userEvent.clear(field());
    if (text) await userEvent.type(field(), text);
};

beforeEach(() => {
    vi.clearAllMocks();
    sent = [];
    outcome = 'ok';
    readFails = false;
    vi.mocked(mealPlanAPI.getMealPlansDateBounded).mockReset().mockResolvedValue([]);
    vi.mocked(dailyNoteAPI.getDailyNotes).mockReset().mockImplementation(async start => {
        read();
        return Array.from({ length: 7 }, (_, i) => row(toDateKey(addDays(start, i)))).filter(note => note !== null);
    });
    vi.mocked(dailyNoteAPI.getDailyNoteByDay).mockReset().mockImplementation(async day => {
        read();
        return row(toDateKey(day));
    });
    vi.mocked(dailyNoteAPI.setDailyNote).mockReset().mockImplementation(async (day, note) => {
        sent.push(note);
        if (outcome === 'refuse') throw new TypeError('Failed to fetch');
        const date = toDateKey(day);
        const wanted = note.notes.trim();
        const current = stored.get(date) ?? null;
        if (current !== (wanted || null)) {
            if (current !== note.shown) throw new APIError('The note was changed since it was read.', 409);
            if (wanted) stored.set(date, wanted);
            else stored.delete(date);
        }
        if (outcome === 'lose') throw new TypeError('Failed to fetch');
        return row(date);
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('Days cells', () => {
    it('show each day\'s note, and say what a tap does', async () => {
        await renderPlanner({ 1: 'Soccer', 7: 'Next week' });
        const monday = dayCell(1);
        expect(within(monday).getByText('Soccer')).toBeInTheDocument();
        expect(monday).toHaveAccessibleName(/edit the note$/);
        expect(monday).toHaveAccessibleDescription('Soccer');
        expect(dayCell(2)).toHaveAccessibleName(/add a note$/);
        expect(screen.queryByText('Next week')).not.toBeInTheDocument();
    });

    it('follow the selected week, and ignore a late answer for the one left', async () => {
        let answerLate!: (notes: DailyNote[]) => void;
        vi.mocked(dailyNoteAPI.getDailyNotes).mockReturnValueOnce(new Promise(resolve => { answerLate = resolve; }));
        await renderPlanner({ 7: 'Next week' });
        await press('Next week');
        expect(await screen.findByText('Next week', { selector: 'span' })).toBeInTheDocument();
        await act(async () => answerLate([]));
        expect(screen.getByText('Next week', { selector: 'span' })).toBeInTheDocument();
    });

    it('keep the meals when the notes fail to load, with a Retry of their own', async () => {
        readFails = true;
        await renderPlanner({ 1: 'Soccer' });
        expect(await screen.findByRole('alert')).toHaveTextContent('Couldn\'t load the day notes');
        expect(screen.getAllByText('Add Meal')).toHaveLength(21);

        readFails = false;
        await press('Retry loading day notes');
        expect(await screen.findByText('Soccer')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('do not open the editor while a panel is open', async () => {
        await renderPlanner();
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        fireEvent.click(dayCell(1));
        expect(dialog()).not.toBeInTheDocument();
    });
});

describe('the note editor', () => {
    it('adds a note, and focuses the field only for a new one', async () => {
        await renderPlanner({ 1: 'Soccer' });
        await openNote(2);
        expect(field()).toHaveFocus();
        expect(isModalDialogOpen()).toBe(true);
        await type('Late shift');
        await press('Save');
        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        expect(within(dayCell(2)).getByText('Late shift')).toBeInTheDocument();
        expect(sent).toMatchObject([{ notes: 'Late shift', shown: null, withdraws: [] }]);

        await openNote(1);
        expect(field()).toHaveValue('Soccer');
        expect(field()).not.toHaveFocus();
    });

    it('removes a note saved empty', async () => {
        await renderPlanner({ 1: 'Soccer' });
        await openNote(1);
        await type('');
        await press('Save');
        await waitFor(() => expect(dayCell(1)).toHaveAccessibleName(/add a note$/));
        expect(stored.size).toBe(0);
    });

    it('shows the saved note also when the reload after it fails', async () => {
        await renderPlanner();
        await openNote(1);
        await type('Soccer');
        readFails = true;
        await press('Save');
        expect(await screen.findByRole('alert')).toHaveTextContent('Couldn\'t load the day notes');
        expect(within(dayCell(1)).getByText('Soccer')).toBeInTheDocument();
    });

    it('opens on what is stored now, not on an old grid', async () => {
        await renderPlanner({ 1: 'Soccer' });
        stored.set(key(1), 'Soccer at 6');
        await openNote(1);
        expect(field()).toHaveValue('Soccer at 6');
    });

    it('offers no field until the note is read', async () => {
        await renderPlanner({ 1: 'Soccer' });
        readFails = true;
        await userEvent.click(dayCell(1));
        expect(await screen.findByText('Could not load the note.')).toBeInTheDocument();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
        readFails = false;
        await press('Retry');
        expect(await screen.findByRole('textbox')).toHaveValue('Soccer');
    });

    it('sends a double tap once and stays open until the answer', async () => {
        await renderPlanner();
        await openNote(1);
        await type('Soccer');
        let release!: () => void;
        const write = vi.mocked(dailyNoteAPI.setDailyNote).getMockImplementation()!;
        const held = new Promise<void>(resolve => { release = resolve; });
        vi.mocked(dailyNoteAPI.setDailyNote).mockImplementation(async (...args) => { await held; return write(...args); });
        const save = screen.getByRole('button', { name: 'Save' });
        act(() => { save.click(); save.click(); });

        expect(save).toBeDisabled();
        expect(field()).toHaveAttribute('readonly');
        await userEvent.keyboard('{Escape}');
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(dialog()).toBeInTheDocument();
        await act(async () => release());
        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        expect(sent).toHaveLength(1);
    });
});

describe('a save that does not go through', () => {
    it.each(['refuse', 'lose'] as const)('keeps the text, is not called saved, and can be sent again (%s)', async how => {
        await renderPlanner();
        await openNote(1);
        await type('Soccer');
        outcome = how;
        await press('Save');
        expect(await screen.findByText(/may be stored or not/)).toBeInTheDocument();
        expect(field()).toHaveValue('Soccer');

        outcome = 'ok';
        await press('Save');
        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        expect(sent[1].withdraws).toEqual([sent[0].saveId]);
        expect(sent[1].saveId).not.toBe(sent[0].saveId);
        expect(stored.get(key(1))).toBe('Soccer');
    });

    it('treats a 5xx as unknown and a 4xx as refused', async () => {
        await renderPlanner();
        await openNote(1);
        await type('Soccer');
        vi.mocked(dailyNoteAPI.setDailyNote).mockRejectedValueOnce(new APIError('proxy', 502));
        await press('Save');
        expect(await screen.findByText(/may be stored or not/)).toBeInTheDocument();
        vi.mocked(dailyNoteAPI.setDailyNote).mockRejectedValueOnce(new APIError('no', 422));
        await press('Save');
        expect(await screen.findByText(/was not saved/)).toBeInTheDocument();
        expect(field()).toHaveValue('Soccer');
        // The refused save withdrew nothing for certain.
        await press('Save');
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0].withdraws).toHaveLength(1);
    });

    it('still sends a text put back after an unanswered save, and shows what that save stored', async () => {
        await renderPlanner({ 1: 'Soccer' });
        await openNote(1);
        await type('Late shift');
        outcome = 'lose';
        await press('Save');
        await screen.findByText(/may be stored or not/);
        outcome = 'ok';
        await type('Soccer');
        await press('Save');
        expect(await screen.findByText('Late shift')).toBeInTheDocument();
        await press('Save');
        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        expect(stored.get(key(1))).toBe('Soccer');
    });

    it('is no longer in doubt once the server refused a later one', async () => {
        await renderPlanner();
        await openNote(1);
        await type('Mine');
        outcome = 'refuse';
        await press('Save');
        await screen.findByText(/may be stored or not/);
        outcome = 'ok';
        stored.set(key(1), 'Theirs');
        await press('Save');
        await screen.findByText('Theirs');
        await type('Theirs');
        await press('Cancel');
        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    });

    it('asks before closing in doubt, and then shows what was stored', async () => {
        await renderPlanner();
        await openNote(1);
        await type('Soccer');
        outcome = 'lose';
        await press('Save');
        await screen.findByText(/may be stored or not/);
        await type('');
        await press('Cancel');
        expect(within(screen.getByRole('alertdialog')).getByText(/may be stored or not/)).toBeInTheDocument();
        await press('Discard');
        expect(await within(dayCell(1)).findByText('Soccer')).toBeInTheDocument();
    });
});

describe('a note changed on another device', () => {
    it('is shown first, and replaced only by a second Save', async () => {
        await renderPlanner({ 1: 'Soccer' });
        await openNote(1);
        await type('Mine');
        stored.set(key(1), 'Theirs');
        await press('Save');
        expect(await screen.findByText('Theirs')).toBeInTheDocument();
        expect(field()).toHaveValue('Mine');
        expect(stored.get(key(1))).toBe('Theirs');

        await press('Save');
        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        expect(stored.get(key(1))).toBe('Mine');
    });

    it('is shown again when it changed once more', async () => {
        await renderPlanner({ 1: 'Soccer' });
        await openNote(1);
        await type('Mine');
        for (const theirs of ['Theirs', 'Theirs again']) {
            stored.set(key(1), theirs);
            await press('Save');
            expect(await screen.findByText(theirs)).toBeInTheDocument();
        }
        expect(stored.get(key(1))).toBe('Theirs again');
    });

    it('says so when it was removed', async () => {
        await renderPlanner({ 1: 'Soccer' });
        await openNote(1);
        await type('Mine');
        stored.delete(key(1));
        await press('Save');
        expect(await screen.findByText('The note was removed since you opened it.')).toBeInTheDocument();
        await press('Save');
        await waitFor(() => expect(stored.get(key(1))).toBe('Mine'));
    });

    it('is not replaced while it cannot be read', async () => {
        await renderPlanner({ 1: 'Soccer' });
        await openNote(1);
        await type('Mine');
        stored.set(key(1), 'Theirs');
        readFails = true;
        for (let tries = 0; tries < 2; tries++) {
            await press('Save');
            expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
            expect(stored.get(key(1))).toBe('Theirs');
        }
        readFails = false;
        await press('Save');
        expect(await screen.findByText('Theirs')).toBeInTheDocument();
    });
});

describe('closing the editor', () => {
    it('closes at once when nothing was changed, without a save', async () => {
        await renderPlanner({ 1: 'Soccer' });
        for (const how of ['Save', 'Cancel', 'Close']) {
            await openNote(1);
            await userEvent.type(field(), '  ');
            await press(how);
            await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        }
        expect(sent).toEqual([]);
        expect(dayCell(1)).toHaveFocus();
    });

    it.each(['Cancel', 'Close', 'Escape'])('asks before unsaved text is lost (%s)', async how => {
        await renderPlanner({ 1: 'Soccer' });
        await openNote(1);
        await type('Late shift');
        const close = () => (how === 'Escape' ? userEvent.keyboard('{Escape}') : press(how));
        await close();
        expect(screen.getByRole('alertdialog')).toHaveTextContent('have not been saved');
        await press('Keep editing');
        expect(field()).toHaveValue('Late shift');
        await close();
        await press('Discard');
        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        expect(stored.get(key(1))).toBe('Soccer');
        expect(sent).toEqual([]);
    });
});
