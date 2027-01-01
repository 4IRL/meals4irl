import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { dailyNoteAPI } from '@/api/dailyNoteAPI';
import { toDateKey } from '@/lib/weeks';
import type { DailyNote } from '@/types/MealPlanTypes';

// The day notes of the week shown. They load beside the meal plans, and a failure never hides the meals.
export const useDailyNotes = (weekStart: Date) => {
    const [notes, setNotes] = useState<DailyNote[]>([]);
    const [error, setError] = useState<string | null>(null);
    const weekRef = useRef(weekStart);
    useLayoutEffect(() => { weekRef.current = weekStart; }, [weekStart]);

    // Only the latest request may write, as for the meal plans.
    const fetchSeqRef = useRef(0);
    const reload = useCallback(async () => {
        const seq = ++fetchSeqRef.current;
        setError(null);
        try {
            const rows = await dailyNoteAPI.getDailyNotes(weekRef.current);
            if (seq === fetchSeqRef.current) setNotes(rows);
        } catch (err) {
            if (seq === fetchSeqRef.current) setError(err instanceof Error ? err.message : 'Failed to load the day notes');
        }
    }, []);
    useEffect(() => { reload(); }, [reload, weekStart]);

    // Found by date, so notes still held from another week never show in this one.
    const noteOf = (day: Date): string | null => {
        const key = toDateKey(day);
        return notes.find(note => note.day === key)?.notes ?? null;
    };

    // Shows a note as it was just read or saved, also if the reload after it fails.
    const showNote = (day: Date, note: DailyNote | null) => {
        const key = toDateKey(day);
        setNotes(shown => [...shown.filter(other => other.day !== key), ...(note ? [note] : [])]);
    };

    return { noteOf, showNote, error, reload };
};
