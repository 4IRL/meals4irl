import { useEffect, useRef } from 'react';

import { isModalDialogOpen } from '@/lib/openDialog';

/**
 * Calls `onOutsideClick` for a click or tap outside the element that gets the returned props.
 *
 * It waits for the `click`, not the press: scrolling the page behind is no click, and what was
 * tapped has handled it first, so one tap never closes a panel and opens another. Inside also counts:
 * - a portal opened from the element (a menu, a popover), whose events React passes up to its owner;
 * - a drag that started inside, such as a text selection;
 * - anything while a modal dialog is open: it lies over the element, and closing it is not a click outside.
 */
export const useOutsideClick = <Target extends HTMLElement>(onOutsideClick: () => void) => {
    const ref = useRef<Target>(null);
    const pressedInside = useRef(false);
    const clickedInside = useRef(false);
    const callback = useRef(onOutsideClick);
    useEffect(() => { callback.current = onOutsideClick; }, [onOutsideClick]);

    useEffect(() => {
        const isInside = (event: Event) => event.target instanceof Node && ref.current?.contains(event.target) === true;
        // Decided as the click arrives, before anything it does removes its target or closes a dialog.
        // Stays false for the click that opened the element: this listener was not there yet.
        let counts = false;

        const startPress = (event: Event) => { pressedInside.current = isInside(event); };
        const startClick = (event: Event) => {
            clickedInside.current = pressedInside.current || isInside(event);
            pressedInside.current = false;
            // A toast lies over the panel without being part of it.
            counts = !isModalDialogOpen() && !(event.target instanceof Element && event.target.closest('.MuiSnackbar-root'));
        };
        const endClick = () => {
            if (counts && !clickedInside.current) callback.current();
            counts = false;
        };
        window.addEventListener('pointerdown', startPress, true);
        window.addEventListener('click', startClick, true);
        window.addEventListener('click', endClick);
        return () => {
            window.removeEventListener('pointerdown', startPress, true);
            window.removeEventListener('click', startClick, true);
            window.removeEventListener('click', endClick);
        };
    }, []);

    return {
        ref,
        // React's own events also come from the element's portals; both run between the two above.
        onPointerDownCapture: () => { pressedInside.current = true; },
        onClickCapture: () => { clickedInside.current = true; },
    };
};
