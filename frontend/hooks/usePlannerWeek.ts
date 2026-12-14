import { useCallback, useMemo, useState } from 'react';
import { useIdleReset } from '@/hooks/useIdleReset';
import { useMidnightClock } from '@/hooks/useMidnightClock';
import { addWeeks, formatWeekRange, fromDateKey, startOfWeek, toDateKey } from '@/lib/weeks';

export type PlannerWeek = {
    start: Date; // local midnight of the selected Sunday; identity-stable per week
    offset: number; // weeks from the current Sunday-start week
    isCurrent: boolean; // offset === 0
    label: string; // formatWeekRange(start, today)
    previous: () => void;
    next: () => void;
    reset: () => void;
};

// The planner's selected week, as an offset from the current week. M4I calls this hook, so the
// offset lives above the tab switch and survives it; nothing persists it, so a reload starts at
// the current week. "Today" follows the midnight clock, and 5 idle minutes reset the offset.
export const usePlannerWeek = (): PlannerWeek => {
    const today = useMidnightClock();
    const [offset, setOffset] = useState(0);

    // Keyed on the date string, so a midnight that is not a Sunday keeps the same Date and
    // downstream effects (the meal-plan fetch) do not re-run.
    const startKey = toDateKey(addWeeks(startOfWeek(today), offset));
    const start = useMemo(() => fromDateKey(startKey), [startKey]);

    const previous = useCallback(() => setOffset((current) => current - 1), []);
    const next = useCallback(() => setOffset((current) => current + 1), []);
    const reset = useCallback(() => setOffset(0), []);
    useIdleReset({ onIdle: reset });

    const label = formatWeekRange(start, today);

    return useMemo(
        () => ({ start, offset, isCurrent: offset === 0, label, previous, next, reset }),
        [start, offset, label, previous, next, reset],
    );
};
