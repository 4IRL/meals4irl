import { useLayoutEffect, useRef } from 'react';

/**
 * Moving a row in the page drops its focus and slides it from under the thumb. This gives both back, so
 * a row can be moved several places by tapping one spot. Call the result with the id of the button
 * pressed, before `rows` change.
 */
export const useHeldPlace = (rows: unknown): ((id: string) => void) => {
    const heldRef = useRef<{ id: string; top: number } | null>(null);
    useLayoutEffect(() => {
        const held = heldRef.current;
        const button = held && document.getElementById(held.id);
        heldRef.current = null;
        if (!held || !button) return;
        button.focus({ preventScroll: true });
        const scroller = button.closest('[data-scroller]');
        if (scroller) scroller.scrollTop += button.getBoundingClientRect().top - held.top;
    }, [rows]);
    return id => {
        const button = document.getElementById(id);
        if (button) heldRef.current = { id, top: button.getBoundingClientRect().top };
    };
};
