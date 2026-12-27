// Ported from chores4irl's frontend/src/hooks/useIsTouchDevice.ts.
import { useEffect, useState } from 'react';

// `(pointer: coarse)` describes the primary pointer, so a laptop with a
// touchscreen but a mouse as its main input counts as a mouse device.
const COARSE_POINTER = '(pointer: coarse)';

const matchesCoarse = (): boolean => window.matchMedia?.(COARSE_POINTER).matches ?? false;

export function useIsTouchDevice(): boolean {
    const [isTouch, setIsTouch] = useState(matchesCoarse);

    useEffect(() => {
        const query = window.matchMedia?.(COARSE_POINTER);
        if (!query) return;
        const handleChange = (event: MediaQueryListEvent) => setIsTouch(event.matches);
        query.addEventListener('change', handleChange);
        return () => query.removeEventListener('change', handleChange);
    }, []);

    return isTouch;
}
