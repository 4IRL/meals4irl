import dayjs from 'dayjs';

// Sunday-start week helpers shared by the planner's hooks and components.
// Every Date returned here is a local midnight built from calendar fields
// (never millisecond arithmetic), so day and week steps stay on midnight
// across DST changes.

// Local midnight of the Sunday that starts the week containing `date`.
export const startOfWeek = (date: Date): Date =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());

// Local midnight `days` calendar days after `date` (negative goes back).
export const addDays = (date: Date, days: number): Date =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export const addWeeks = (weekStart: Date, weeks: number): Date => addDays(weekStart, 7 * weeks);

// The local calendar date as 'YYYY-MM-DD'.
export const toDateKey = (date: Date): string => dayjs(date).format('YYYY-MM-DD');

// Local midnight of a 'YYYY-MM-DD' key (not `new Date(key)`, which parses as UTC midnight).
export const fromDateKey = (key: string): Date => {
    const [year, month, day] = key.split('-').map(Number);
    return new Date(year, month - 1, day);
};

// "Dec 13–19", "Nov 29–Dec 5", and ", <year>" appended only when the last day
// falls in a year other than today's ("Dec 27–Jan 2, 2027").
export const formatDateRange = (start: Date, end: Date, today: Date): string => {
    const startText = dayjs(start).format('MMM D');
    const sameMonth =
        end.getMonth() === start.getMonth() && end.getFullYear() === start.getFullYear();
    const endText = dayjs(end).format(sameMonth ? 'D' : 'MMM D');
    const yearText = end.getFullYear() !== today.getFullYear() ? `, ${end.getFullYear()}` : '';
    return `${startText}–${endText}${yearText}`;
};

export const formatWeekRange = (weekStart: Date, today: Date): string =>
    formatDateRange(weekStart, addDays(weekStart, 6), today);
