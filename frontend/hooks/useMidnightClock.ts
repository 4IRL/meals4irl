import { useEffect, useState } from 'react';
import { toDateKey } from '@/lib/weeks';

// "Today", re-rendered at each local midnight. Ported from chores-reaper's
// frontend/src/hooks/useMidnightClock.ts (without date-fns), plus a catch-up
// on visibilitychange/pageshow for a device that slept past midnight.
export const useMidnightClock = (): Date => {
    const [now, setNow] = useState(() => new Date());

    // Arm a timer for the next local midnight; the [now] dependency re-arms it after each fire.
    useEffect(() => {
        const nowMs = Date.now();
        const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
        const timer = setTimeout(() => setNow(new Date()), Math.max(nextMidnight - nowMs, 0));
        return () => clearTimeout(timer);
    }, [now]);

    // A timer does not fire on time while the device sleeps, so re-read the date when the
    // page is shown again; the same day keeps the same Date (no re-render, no refetch).
    useEffect(() => {
        const catchUp = () => setNow((prev) => (toDateKey(prev) === toDateKey(new Date()) ? prev : new Date()));
        const onVisible = () => {
            if (document.visibilityState === 'visible') catchUp();
        };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('pageshow', catchUp);
        return () => {
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('pageshow', catchUp);
        };
    }, []);

    return now;
};
