import { toDateKey } from '@/lib/weeks';
import type { DailyNote, DailyNoteSet } from '@/types/MealPlanTypes';
import { APIError, BaseAPI } from './baseAPI';

// A save without an answer by then counts as lost, so the editor does not stay locked.
const SAVE_TIMEOUT_MS = 20_000;

class DailyNoteAPI extends BaseAPI {
    // The notes of the seven days from `startDate`.
    async getDailyNotes(startDate: Date): Promise<DailyNote[]> {
        return this.request<DailyNote[]>(`/daily_notes/?start_date=${toDateKey(startDate)}`);
    }

    // null when the date has no note.
    async getDailyNoteByDay(day: Date): Promise<DailyNote | null> {
        try {
            return await this.request<DailyNote>(`/daily_note/by_day/${toDateKey(day)}`);
        } catch (error) {
            if (error instanceof APIError && error.status === 404) return null;
            throw error;
        }
    }

    // Answers the note the date now has, null when it was cleared. A 409: the date no longer holds `shown`.
    async setDailyNote(day: Date, note: DailyNoteSet): Promise<DailyNote | null> {
        return this.request<DailyNote | null>(`/daily_note/by_day/${toDateKey(day)}`, {
            method: 'PUT',
            body: JSON.stringify(note),
            signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
        });
    }
}

export const dailyNoteAPI = new DailyNoteAPI();
