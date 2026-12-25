import { useSyncExternalStore } from 'react';

// How a swiped row behaves. 'ios': swipe left to reveal the buttons, then tap
// one. 'android': swipe right to delete, left to edit.
export type SwipeStyle = 'ios' | 'android';

// Saved per device: the app has no sign-in, so there is no current user to
// save it for (F42 adds login).
export const SWIPE_STYLE_KEY = 'm4i.swipeStyle';

const listeners = new Set<() => void>();
// Holds a choice that storage refused (e.g. private browsing) until reload.
let unsaved: SwipeStyle | null = null;

// Until the user picks one, the style follows the device.
function readSwipeStyle(): SwipeStyle {
    if (unsaved) return unsaved;
    try {
        const saved = localStorage.getItem(SWIPE_STYLE_KEY);
        if (saved === 'ios' || saved === 'android') return saved;
    } catch {
        // Storage is blocked; fall through to the device default.
    }
    return /android/i.test(navigator.userAgent) ? 'android' : 'ios';
}

export function setSwipeStyle(style: SwipeStyle): void {
    try {
        localStorage.setItem(SWIPE_STYLE_KEY, style);
        unsaved = null;
    } catch {
        unsaved = style;
    }
    listeners.forEach(notify => notify());
}

function subscribe(notify: () => void): () => void {
    listeners.add(notify);
    // Another tab of the app changed the setting.
    window.addEventListener('storage', notify);
    return () => {
        listeners.delete(notify);
        window.removeEventListener('storage', notify);
    };
}

export const useSwipeStyle = (): SwipeStyle => useSyncExternalStore(subscribe, readSwipeStyle);
