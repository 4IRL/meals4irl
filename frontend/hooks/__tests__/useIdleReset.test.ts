import { renderHook, act } from '@testing-library/react';
import { vi } from 'vitest';
import { IDLE_RESET_MS, useIdleReset } from '@/hooks/useIdleReset';

// Ported from chores4irl's frontend/src/hooks/useIdleReset.test.ts.

const setVisibilityState = (state: 'visible' | 'hidden'): void => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    Object.defineProperty(document, 'hidden', { configurable: true, value: state === 'hidden' });
};

const setVisibility = (state: 'visible' | 'hidden'): void => {
    act(() => {
        setVisibilityState(state);
        document.dispatchEvent(new Event('visibilitychange'));
    });
};

const advance = (ms: number): void => {
    act(() => {
        vi.advanceTimersByTime(ms);
    });
};

const dispatchOnWindow = (type: string): void => {
    act(() => {
        window.dispatchEvent(new Event(type));
    });
};

const appendModalDialog = (role: 'dialog' | 'alertdialog' = 'dialog'): HTMLElement => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', role);
    dialog.setAttribute('aria-modal', 'true');
    document.body.appendChild(dialog);
    return dialog;
};

const setup = (timeoutMs: number | null = 1000) => {
    const onIdle = vi.fn();
    const hook = renderHook(
        ({ callback }: { callback: () => void }) =>
            useIdleReset(timeoutMs === null ? { onIdle: callback } : { onIdle: callback, timeoutMs }),
        { initialProps: { callback: onIdle } },
    );
    return { onIdle, hook };
};

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    // Remove the own-property stubs so jsdom's prototype getters come back.
    Reflect.deleteProperty(document, 'visibilityState');
    Reflect.deleteProperty(document, 'hidden');
    vi.useRealTimers();
    document.body.replaceChildren();
});

describe('useIdleReset', () => {
    it('fires once at the timeout with no input, not a millisecond before', () => {
        const { onIdle } = setup();
        advance(999);
        expect(onIdle).not.toHaveBeenCalled();
        advance(1);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('defaults the timeout to IDLE_RESET_MS (five minutes)', () => {
        expect(IDLE_RESET_MS).toBe(5 * 60_000);
        const { onIdle } = setup(null);
        advance(IDLE_RESET_MS - 1);
        expect(onIdle).not.toHaveBeenCalled();
        advance(1);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it.each(['pointerdown', 'keydown', 'wheel', 'touchstart', 'input'])(
        'a %s on window pushes the deadline back',
        (type) => {
            const { onIdle } = setup();
            advance(600);
            dispatchOnWindow(type);
            advance(999);
            expect(onIdle).not.toHaveBeenCalled();
            advance(1);
            expect(onIdle).toHaveBeenCalledTimes(1);
        },
    );

    it.each(['focus', 'scroll', 'pointermove'])('a %s on window does not re-arm', (type) => {
        const { onIdle } = setup();
        advance(600);
        dispatchOnWindow(type);
        advance(400);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('a visibilitychange that stays visible does not re-arm', () => {
        const { onIdle } = setup();
        advance(600);
        setVisibility('visible');
        advance(399);
        expect(onIdle).not.toHaveBeenCalled();
        advance(1);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('a rerender with the same callback does not re-arm', () => {
        const { onIdle, hook } = setup();
        advance(600);
        hook.rerender({ callback: onIdle });
        advance(400);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('re-arms after each fire', () => {
        const { onIdle } = setup();
        advance(1000);
        expect(onIdle).toHaveBeenCalledTimes(1);
        advance(1000);
        expect(onIdle).toHaveBeenCalledTimes(2);
    });

    it('stays armed after onIdle throws', () => {
        const { onIdle } = setup();
        onIdle.mockImplementationOnce(() => {
            throw new Error('onIdle failed');
        });
        expect(() => advance(1000)).toThrow('onIdle failed');
        expect(onIdle).toHaveBeenCalledTimes(1);
        advance(1000);
        expect(onIdle).toHaveBeenCalledTimes(2);
    });

    it('starts a fresh timeout when the wall clock goes backwards', () => {
        const { onIdle } = setup();
        advance(500);
        vi.setSystemTime(Date.now() - 10_000);
        advance(500);
        expect(onIdle).not.toHaveBeenCalled();
        advance(1000);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('skips the call while a modal dialog is open and retries a full timeout later', () => {
        const { onIdle } = setup();
        const dialog = appendModalDialog();
        advance(1000);
        expect(onIdle).not.toHaveBeenCalled();
        advance(1000);
        expect(onIdle).not.toHaveBeenCalled();
        dialog.remove();
        advance(1000);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('also skips while a modal alertdialog is open', () => {
        const { onIdle } = setup();
        appendModalDialog('alertdialog');
        advance(1000);
        expect(onIdle).not.toHaveBeenCalled();
    });

    it('counts the restart from the held deadline, not from the dialog closing', () => {
        const { onIdle } = setup();
        const dialog = appendModalDialog();
        advance(1000);
        advance(1);
        dialog.remove();
        advance(998);
        expect(onIdle).not.toHaveBeenCalled();
        advance(1);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('catches up at once when the page becomes visible after the deadline passed', () => {
        const { onIdle } = setup();
        setVisibility('hidden');
        vi.setSystemTime(Date.now() + 5000);
        setVisibility('visible');
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('catches up at once on pageshow after the deadline passed', () => {
        const { onIdle } = setup();
        vi.setSystemTime(Date.now() + 5000);
        dispatchOnWindow('pageshow');
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('keeps the original deadline when the page is visible again before it', () => {
        const { onIdle } = setup();
        advance(400);
        setVisibility('hidden');
        advance(200);
        setVisibility('visible');
        advance(399);
        expect(onIdle).not.toHaveBeenCalled();
        advance(1);
        expect(onIdle).toHaveBeenCalledTimes(1);
    });

    it('calls the latest onIdle after a rerender with a new callback, without re-arming', () => {
        const { onIdle, hook } = setup();
        const nextOnIdle = vi.fn();
        advance(600);
        hook.rerender({ callback: nextOnIdle });
        advance(400);
        expect(onIdle).not.toHaveBeenCalled();
        expect(nextOnIdle).toHaveBeenCalledTimes(1);
    });

    it('clears its timer and listeners on unmount', () => {
        const { onIdle, hook } = setup();
        hook.unmount();
        expect(vi.getTimerCount()).toBe(0);
        vi.setSystemTime(Date.now() + 5000);
        dispatchOnWindow('pageshow');
        setVisibility('visible');
        advance(5000);
        expect(onIdle).not.toHaveBeenCalled();
    });
});
