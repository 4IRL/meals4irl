import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { dailyNoteAPI } from '@/api/dailyNoteAPI';
import { fromDateKey } from '@/lib/weeks';

const answer = (status: number, body: unknown) =>
    ({ ok: status < 300, status, json: async () => body }) as Response;

const DAY = fromDateKey('2025-10-08');
const NOTE = { id: 1, day: '2025-10-08', notes: 'Soccer' };

describe('dailyNoteAPI', () => {
    let fetchMock: Mock<typeof fetch>;

    beforeEach(() => {
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('getDailyNotes GETs the week with a trailing slash before the query', async () => {
        fetchMock.mockResolvedValue(answer(200, [NOTE]));
        expect(await dailyNoteAPI.getDailyNotes(fromDateKey('2025-10-05'))).toEqual([NOTE]);
        expect(fetchMock.mock.calls[0][0]).toBe('/api/daily_notes/?start_date=2025-10-05');
    });

    it('getDailyNoteByDay answers null for a date without a note, and fails on anything else', async () => {
        fetchMock.mockResolvedValueOnce(answer(200, NOTE));
        expect(await dailyNoteAPI.getDailyNoteByDay(DAY)).toEqual(NOTE);
        expect(fetchMock.mock.calls[0][0]).toBe('/api/daily_note/by_day/2025-10-08');

        fetchMock.mockResolvedValueOnce(answer(404, { detail: 'Daily note not found.' }));
        expect(await dailyNoteAPI.getDailyNoteByDay(DAY)).toBeNull();

        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        fetchMock.mockResolvedValueOnce(answer(500, {}));
        await expect(dailyNoteAPI.getDailyNoteByDay(DAY)).rejects.toThrow();
    });

    it('setDailyNote PUTs to the date, gives up in the end, and passes on a cleared note as null', async () => {
        fetchMock.mockResolvedValue(answer(200, null));
        const note = { notes: '', shown: 'Soccer', saveId: 'b', withdraws: ['a'] };
        expect(await dailyNoteAPI.setDailyNote(DAY, note)).toBeNull();
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/daily_note/by_day/2025-10-08');
        expect(options).toMatchObject({ method: 'PUT', body: JSON.stringify(note) });
        expect(options?.signal).toBeInstanceOf(AbortSignal);
    });
});
