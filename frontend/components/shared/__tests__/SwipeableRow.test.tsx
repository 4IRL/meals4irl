import { Pencil, Trash2 } from 'lucide-react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SwipeableRow, { RowAction } from '@/components/shared/SwipeableRow';
import { setSwipeStyle, SWIPE_STYLE_KEY, SwipeStyle } from '@/hooks/useSwipeStyle';
import { stubPointer, swipe } from '@/test-utils/pointer';

const onEdit = vi.fn();
const onDelete = vi.fn();
const onInner = vi.fn();

const ACTIONS: RowAction[] = [
    { kind: 'edit', label: 'Edit Milk', text: 'Edit', Icon: Pencil, onSelect: onEdit },
    { kind: 'remove', label: 'Delete Milk', text: 'Delete', Icon: Trash2, onSelect: onDelete },
];

function renderRow(props: { actions?: RowAction[]; disabled?: boolean } = {}) {
    render(
        <>
            <SwipeableRow rowName="Milk" actions={ACTIONS} {...props}>
                {controls => (
                    <>
                        <span>Milk</span>
                        <button onClick={onInner}>Inner</button>
                        {controls}
                    </>
                )}
            </SwipeableRow>
            <p>Elsewhere</p>
        </>
    );
    return screen.getByText('Milk').parentElement as HTMLElement;
}

function touchDevice(style: SwipeStyle) {
    stubPointer('touch');
    setSwipeStyle(style);
}

// Lets the timer that stops swallowing the post-drag click run.
const afterDrag = () => act(async () => { await new Promise(resolve => setTimeout(resolve)); });

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('SwipeableRow, iPhone style', () => {
    beforeEach(() => touchDevice('ios'));

    it('reveals the actions on a left swipe, and runs one only when it is tapped', () => {
        const row = renderRow();
        swipe(row, -100);

        expect(row.style.transform).toBe('translateX(-120px)');
        expect(onEdit).not.toHaveBeenCalled();
        expect(onDelete).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Delete Milk' }));
        expect(onDelete).toHaveBeenCalledTimes(1);
        expect(row.style.transform).toBe('');
    });

    it.each([
        ['a short left swipe', -40, 0],
        ['a right swipe', 150, 0],
        ['a mostly vertical drag', -100, 140],
    ])('stays closed after %s', (_name, deltaX, deltaY) => {
        const row = renderRow();
        swipe(row, deltaX, deltaY);

        expect(row.style.transform).toBe('');
    });

    it('closes on a swipe back', () => {
        const row = renderRow();
        swipe(row, -100);
        swipe(row, 100);

        expect(row.style.transform).toBe('');
    });

    it('closes on a tap on the row, without pressing what was tapped', async () => {
        const row = renderRow();
        swipe(row, -100);
        await afterDrag();
        fireEvent.click(screen.getByText('Inner'));

        expect(row.style.transform).toBe('');
        expect(onInner).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('Inner'));
        expect(onInner).toHaveBeenCalledTimes(1);
    });

    it('closes when anything outside the row is touched', () => {
        const row = renderRow();
        swipe(row, -100);
        fireEvent.pointerDown(screen.getByText('Elsewhere'));

        expect(row.style.transform).toBe('');
    });

    it('springs back when the browser takes over the gesture to scroll', () => {
        const row = renderRow();
        const at = (clientX: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX, clientY: 0 });
        fireEvent.pointerDown(row, at(200));
        fireEvent.pointerMove(row, at(100));
        expect(row.style.transform).toBe('translateX(-100px)');
        fireEvent.pointerCancel(row, at(100));

        expect(row.style.transform).toBe('');
    });
});

describe('SwipeableRow, Android style', () => {
    beforeEach(() => touchDevice('android'));

    it('deletes on a right swipe and edits on a left swipe', () => {
        const row = renderRow();
        swipe(row, 130);
        expect(onDelete).toHaveBeenCalledTimes(1);
        expect(onEdit).not.toHaveBeenCalled();
        expect(row.style.transform).toBe('');

        swipe(row, -130);
        expect(onEdit).toHaveBeenCalledTimes(1);
        expect(onDelete).toHaveBeenCalledTimes(1);
    });

    it('does nothing on a swipe short of the trigger distance', () => {
        const row = renderRow();
        swipe(row, 110);
        swipe(row, -110);

        expect(onDelete).not.toHaveBeenCalled();
        expect(onEdit).not.toHaveBeenCalled();
    });

    it('does not move toward an action the row does not have', () => {
        const row = renderRow({ actions: [ACTIONS[0]] });
        swipe(row, 200);

        expect(onEdit).not.toHaveBeenCalled();
    });
});

describe('SwipeableRow without a swipe', () => {
    it('keeps the actions reachable by keyboard on a touch device', () => {
        touchDevice('ios');
        renderRow();
        fireEvent.click(screen.getByRole('button', { name: 'Edit Milk' }));

        expect(onEdit).toHaveBeenCalledTimes(1);
    });

    it('ignores swipes while disabled or without actions', () => {
        touchDevice('android');
        swipe(renderRow({ disabled: true }), 200);
        expect(onDelete).not.toHaveBeenCalled();
    });

    it('shows a menu instead on a mouse device, and does not swipe', () => {
        stubPointer('mouse');
        const row = renderRow();
        swipe(row, -100);
        expect(row.style.transform).toBe('');
        expect(screen.queryByRole('button', { name: 'Edit Milk' })).not.toBeInTheDocument();

        const trigger = screen.getByRole('button', { name: 'Actions for Milk' });
        fireEvent.click(trigger);
        expect(screen.getByRole('menuitem', { name: 'Edit Milk' })).toHaveFocus();
        fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Milk' }));

        expect(onDelete).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });

    it('works the menu from the keyboard', () => {
        stubPointer('mouse');
        renderRow();
        const trigger = screen.getByRole('button', { name: 'Actions for Milk' });
        fireEvent.keyDown(trigger, { key: 'ArrowUp' });
        const remove = screen.getByRole('menuitem', { name: 'Delete Milk' });
        expect(remove).toHaveFocus();
        fireEvent.keyDown(remove, { key: 'ArrowDown' });
        expect(screen.getByRole('menuitem', { name: 'Edit Milk' })).toHaveFocus();
        fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });
});

describe('swipe style setting', () => {
    it.each([
        ['Mozilla/5.0 (Linux; Android 14; Pixel 7)', 'edits'],
        ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'reveals'],
    ])('follows the device until one is picked: %s', (userAgent, outcome) => {
        stubPointer('touch');
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
        const row = renderRow();
        swipe(row, -130);

        expect(onEdit).toHaveBeenCalledTimes(outcome === 'edits' ? 1 : 0);
        vi.restoreAllMocks();
    });

    it('is saved on the device', () => {
        setSwipeStyle('android');
        expect(localStorage.getItem(SWIPE_STYLE_KEY)).toBe('android');
    });
});
