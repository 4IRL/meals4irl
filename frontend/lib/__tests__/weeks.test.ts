import { describe, expect, it } from 'vitest';
import { addDays, addWeeks, formatDateRange, formatWeekRange, fromDateKey, startOfWeek, toDateKey } from '@/lib/weeks';

// The DST cases (addDays, addWeeks) assume a US DST zone (the dev machine runs America/New_York); the TZ is not pinned (DD-15).

// Local-midnight check: same calendar date as the expected local date, at 00:00:00.000.
const expectLocalMidnight = (actual: Date, year: number, monthIndex: number, day: number) => {
    expect(actual.getFullYear()).toBe(year);
    expect(actual.getMonth()).toBe(monthIndex);
    expect(actual.getDate()).toBe(day);
    expect(actual.getHours()).toBe(0);
    expect(actual.getMinutes()).toBe(0);
    expect(actual.getSeconds()).toBe(0);
    expect(actual.getMilliseconds()).toBe(0);
};

describe('startOfWeek', () => {
    it('maps a mid-week afternoon to the previous Sunday at local midnight', () => {
        expectLocalMidnight(startOfWeek(new Date(2026, 11, 16, 15, 30)), 2026, 11, 13);
    });

    it('maps a Sunday to itself at local midnight', () => {
        expectLocalMidnight(startOfWeek(new Date(2026, 11, 13, 18, 45)), 2026, 11, 13);
    });

    it('crosses a month boundary back to the Sunday', () => {
        expectLocalMidnight(startOfWeek(new Date(2026, 11, 2, 9)), 2026, 10, 29);
    });
});

describe('addDays', () => {
    it('adds days and lands on local midnight', () => {
        expectLocalMidnight(addDays(new Date(2026, 11, 13), 6), 2026, 11, 19);
    });

    it('subtracts days with a negative count', () => {
        expectLocalMidnight(addDays(new Date(2026, 11, 13), -14), 2026, 10, 29);
    });

    it('keeps local midnight across the spring-forward change', () => {
        expectLocalMidnight(addDays(new Date(2026, 2, 8), 1), 2026, 2, 9);
    });

    it('keeps local midnight across the fall-back change', () => {
        expectLocalMidnight(addDays(new Date(2026, 10, 1), 7), 2026, 10, 8);
    });
});

describe('addWeeks', () => {
    const start = new Date(2026, 11, 13);

    it('moves back one week', () => {
        expectLocalMidnight(addWeeks(start, -1), 2026, 11, 6);
    });

    it('moves forward two weeks, and three weeks crosses into the next year', () => {
        expectLocalMidnight(addWeeks(start, 2), 2026, 11, 27);
        expectLocalMidnight(addWeeks(start, 3), 2027, 0, 3);
    });

    it('keeps local midnight across the spring-forward change', () => {
        expectLocalMidnight(addWeeks(new Date(2026, 2, 8), 1), 2026, 2, 15);
    });

    it('keeps local midnight across the fall-back change', () => {
        expectLocalMidnight(addWeeks(new Date(2026, 10, 1), 1), 2026, 10, 8);
    });
});

describe('toDateKey', () => {
    it('formats the local calendar date, even late in the day', () => {
        expect(toDateKey(new Date(2026, 11, 13, 23, 59))).toBe('2026-12-13');
    });

    it('zero-pads month and day', () => {
        expect(toDateKey(new Date(2027, 0, 3))).toBe('2027-01-03');
    });
});

describe('fromDateKey', () => {
    it('parses a key to local midnight', () => {
        expectLocalMidnight(fromDateKey('2026-12-13'), 2026, 11, 13);
    });

    it('round-trips with toDateKey', () => {
        expect(toDateKey(fromDateKey('2027-01-03'))).toBe('2027-01-03');
    });
});

describe('formatDateRange', () => {
    it('takes any two days', () => {
        expect(formatDateRange(new Date(2027, 0, 6), new Date(2027, 0, 16), new Date(2027, 0, 6))).toBe('Jan 6–16');
        expect(formatDateRange(new Date(2026, 11, 31), new Date(2027, 0, 9), new Date(2026, 11, 31)))
            .toBe('Dec 31–Jan 9, 2027');
    });
});

describe('formatWeekRange', () => {
    const today2026 = new Date(2026, 11, 16);
    const today2027 = new Date(2027, 0, 5);

    it('shows one month once when the week stays in it', () => {
        expect(formatWeekRange(new Date(2026, 11, 13), today2026)).toBe('Dec 13–19');
    });

    it('names both months when the week crosses a month', () => {
        expect(formatWeekRange(new Date(2026, 10, 29), today2026)).toBe('Nov 29–Dec 5');
    });

    it('appends the year when the last day falls in a year other than today', () => {
        expect(formatWeekRange(new Date(2026, 11, 27), today2026)).toBe('Dec 27–Jan 2, 2027');
    });

    it('omits the year when the week and today share it', () => {
        expect(formatWeekRange(new Date(2027, 0, 3), today2027)).toBe('Jan 3–9');
    });

    it('omits the year when only the first day is in another year', () => {
        expect(formatWeekRange(new Date(2025, 11, 28), today2026)).toBe('Dec 28–Jan 3');
    });

    it('appends the year for a past-year week', () => {
        expect(formatWeekRange(new Date(2025, 11, 21), today2026)).toBe('Dec 21–27, 2025');
    });
});
