import { fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

// jsdom 26.0 has no PointerEvent; without one, fireEvent.pointer* drops the
// coordinates.
if (!window.PointerEvent) {
    class PointerEventStub extends MouseEvent {
        readonly pointerId: number;
        readonly isPrimary: boolean;
        constructor(type: string, init: PointerEventInit = {}) {
            super(type, init);
            this.pointerId = init.pointerId ?? 0;
            this.isPrimary = init.isPrimary ?? false;
        }
    }
    window.PointerEvent = PointerEventStub as unknown as typeof PointerEvent;
}

// jsdom has no matchMedia, so tests run as a mouse device (rows show the "⋮"
// menu). With a coarse pointer, rows swipe and their actions are also plain
// buttons for the keyboard, reachable by label.
export function stubPointer(kind: 'touch' | 'mouse'): void {
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(pointer: coarse)' && kind === 'touch',
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
    }));
}

/** Drags across a row's content by (deltaX, deltaY), in two moves. */
export function swipe(target: Element, deltaX: number, deltaY = 0): void {
    const at = (share: number) => ({
        pointerId: 1,
        isPrimary: true,
        button: 0,
        clientX: 200 + deltaX * share,
        clientY: 200 + deltaY * share,
    });
    fireEvent.pointerDown(target, at(0));
    fireEvent.pointerMove(target, at(0.5));
    fireEvent.pointerMove(target, at(1));
    fireEvent.pointerUp(target, at(1));
}
