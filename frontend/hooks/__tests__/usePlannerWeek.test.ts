import { renderHook, act } from '@testing-library/react';
import { vi } from 'vitest';
import { IDLE_RESET_MS } from '@/hooks/useIdleReset';
import { usePlannerWeek } from '@/hooks/usePlannerWeek';
import { toDateKey } from '@/lib/weeks';

const sleepTo = (date: Date): void => {
    // A sleep moves the wall clock without firing timers; waking shows the page again.
    vi.setSystemTime(date);
    act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
    });
};

beforeEach(() => {
    vi.useFakeTimers();
    // Wednesday, Dec 16 2026, in the Sunday-start week of Dec 13.
    vi.setSystemTime(new Date(2026, 11, 16, 12));
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('usePlannerWeek', () => {
    it('starts on the current week', () => {
        const { result } = renderHook(() => usePlannerWeek());
        expect(result.current.offset).toBe(0);
        expect(result.current.isCurrent).toBe(true);
        expect(toDateKey(result.current.start)).toBe('2026-12-13');
        expect(result.current.label).toBe('Dec 13–19');
    });

    it('next() moves one week forward', () => {
        const { result } = renderHook(() => usePlannerWeek());
        act(() => result.current.next());
        expect(result.current.offset).toBe(1);
        expect(toDateKey(result.current.start)).toBe('2026-12-20');
        expect(result.current.isCurrent).toBe(false);
    });

    it('previous() twice moves two weeks back, across a month', () => {
        const { result } = renderHook(() => usePlannerWeek());
        act(() => result.current.previous());
        act(() => result.current.previous());
        expect(result.current.offset).toBe(-2);
        expect(toDateKey(result.current.start)).toBe('2026-11-29');
        expect(result.current.label).toBe('Nov 29–Dec 5');
    });

    it('reset() returns to the current week', () => {
        const { result } = renderHook(() => usePlannerWeek());
        act(() => result.current.next());
        act(() => result.current.next());
        act(() => result.current.reset());
        expect(result.current.offset).toBe(0);
        expect(result.current.isCurrent).toBe(true);
        expect(toDateKey(result.current.start)).toBe('2026-12-13');
    });

    it('keeps the same start object across a rerender with no change', () => {
        const { result, rerender } = renderHook(() => usePlannerWeek());
        const previous = result.current.start;
        rerender();
        expect(result.current.start).toBe(previous);
    });

    it('returns to the current week after 5 idle minutes', () => {
        const { result } = renderHook(() => usePlannerWeek());
        act(() => result.current.next());
        expect(result.current.offset).toBe(1);

        act(() => {
            vi.advanceTimersByTime(IDLE_RESET_MS);
        });
        expect(result.current.offset).toBe(0);
        expect(toDateKey(result.current.start)).toBe('2026-12-13');
    });

    describe('Sunday rollover', () => {
        // The midnight timer is armed at mount, so set the time before rendering.
        beforeEach(() => {
            vi.setSystemTime(new Date(2026, 11, 19, 23, 59));
        });

        it('rolls the current week over at midnight without a remount', () => {
            const { result } = renderHook(() => usePlannerWeek());
            expect(toDateKey(result.current.start)).toBe('2026-12-13');

            act(() => {
                vi.advanceTimersByTime(60_000);
            });
            expect(result.current.offset).toBe(0);
            expect(toDateKey(result.current.start)).toBe('2026-12-20');
        });

        it('keeps the offset across the rollover', () => {
            const { result } = renderHook(() => usePlannerWeek());
            act(() => result.current.next());

            // Exactly one minute: the full 5-minute span would fire the idle reset first.
            act(() => {
                vi.advanceTimersByTime(60_000);
            });
            expect(result.current.offset).toBe(1);
            expect(toDateKey(result.current.start)).toBe('2026-12-27');
        });

        it('catches up after a short sleep past midnight', () => {
            const { result } = renderHook(() => usePlannerWeek());
            sleepTo(new Date(2026, 11, 20, 0, 1));
            expect(result.current.offset).toBe(0);
            expect(toDateKey(result.current.start)).toBe('2026-12-20');
        });

        it('resets to the new current week after a long sleep', () => {
            const { result } = renderHook(() => usePlannerWeek());
            act(() => result.current.next());

            // The clock's catch-up and the idle reset's catch-up run in the same event, so the
            // reset lands on the new week whatever the listener order.
            sleepTo(new Date(2026, 11, 20, 8, 0));
            expect(result.current.offset).toBe(0);
            expect(toDateKey(result.current.start)).toBe('2026-12-20');
        });
    });

    it('keeps the same start object across a midnight that is not a Sunday', () => {
        vi.setSystemTime(new Date(2026, 11, 16, 23, 59));
        const { result } = renderHook(() => usePlannerWeek());
        const previous = result.current.start;

        act(() => {
            vi.advanceTimersByTime(60_000);
        });
        expect(result.current.start).toBe(previous);
        expect(toDateKey(result.current.start)).toBe('2026-12-13');
    });
});
