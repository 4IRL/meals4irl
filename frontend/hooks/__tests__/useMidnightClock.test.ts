import { renderHook, act } from '@testing-library/react';
import { vi } from 'vitest';
import { useMidnightClock } from '@/hooks/useMidnightClock';
import { toDateKey } from '@/lib/weeks';

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('useMidnightClock', () => {
    it('starts at the current time', () => {
        const now = new Date(2026, 11, 12, 14, 30);
        vi.setSystemTime(now);
        const { result } = renderHook(() => useMidnightClock());
        expect(result.current.getTime()).toBe(now.getTime());
    });

    it('moves to the next day at local midnight, not before', () => {
        // The midnight timer is armed at mount, so set the time before rendering.
        vi.setSystemTime(new Date(2026, 11, 12, 23, 59));
        const { result } = renderHook(() => useMidnightClock());

        act(() => {
            vi.advanceTimersByTime(60_000 - 1);
        });
        expect(toDateKey(result.current)).toBe('2026-12-12');

        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(toDateKey(result.current)).toBe('2026-12-13');
    });

    it('re-arms for the following midnight', () => {
        vi.setSystemTime(new Date(2026, 11, 12, 23, 59));
        const { result } = renderHook(() => useMidnightClock());

        act(() => {
            vi.advanceTimersByTime(60_000);
        });
        expect(toDateKey(result.current)).toBe('2026-12-13');

        act(() => {
            vi.advanceTimersByTime(24 * 60 * 60_000);
        });
        expect(toDateKey(result.current)).toBe('2026-12-14');
    });

    it('clears its timer on unmount', () => {
        vi.setSystemTime(new Date(2026, 11, 12, 14, 30));
        const { unmount } = renderHook(() => useMidnightClock());
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    });

    describe('catch-up after a sleep (jsdom starts visible)', () => {
        it('re-reads the date when the page becomes visible on a later day', () => {
            vi.setSystemTime(new Date(2026, 11, 12, 23, 59));
            const { result } = renderHook(() => useMidnightClock());

            // The device slept past midnight: time moved, but no timer fired.
            vi.setSystemTime(new Date(2026, 11, 13, 8));
            act(() => {
                document.dispatchEvent(new Event('visibilitychange'));
            });
            expect(toDateKey(result.current)).toBe('2026-12-13');
        });

        it('keeps the same Date on a same-day return', () => {
            vi.setSystemTime(new Date(2026, 11, 12, 23, 59));
            const { result } = renderHook(() => useMidnightClock());

            vi.setSystemTime(new Date(2026, 11, 13, 8));
            act(() => {
                document.dispatchEvent(new Event('visibilitychange'));
            });
            const previous = result.current;

            vi.setSystemTime(new Date(2026, 11, 13, 9));
            act(() => {
                document.dispatchEvent(new Event('visibilitychange'));
            });
            expect(result.current).toBe(previous);
        });

        it('catches up on pageshow', () => {
            vi.setSystemTime(new Date(2026, 11, 12, 23, 59));
            const { result } = renderHook(() => useMidnightClock());

            vi.setSystemTime(new Date(2026, 11, 13, 8));
            act(() => {
                window.dispatchEvent(new Event('pageshow'));
            });
            expect(toDateKey(result.current)).toBe('2026-12-13');
        });

        it('removes its listeners on unmount', () => {
            const removeSpy = vi.spyOn(document, 'removeEventListener');
            const windowRemoveSpy = vi.spyOn(window, 'removeEventListener');
            vi.setSystemTime(new Date(2026, 11, 12, 23, 59));
            const { result, unmount } = renderHook(() => useMidnightClock());
            const beforeUnmount = result.current;
            unmount();

            expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
            expect(windowRemoveSpy).toHaveBeenCalledWith('pageshow', expect.any(Function));
            vi.setSystemTime(new Date(2026, 11, 13, 8));
            act(() => {
                window.dispatchEvent(new Event('pageshow'));
            });
            expect(result.current).toBe(beforeUnmount);
        });
    });
});
