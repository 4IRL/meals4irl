import { useState } from 'react';
import { createPortal } from 'react-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useOutsideClick } from '@/hooks/useOutsideClick';

const Box = ({ onOutsideClick }: { onOutsideClick: () => void }) => {
    const [menu, setMenu] = useState(true);
    return (
        <div {...useOutsideClick<HTMLDivElement>(onOutsideClick)}>
            <button type="button">inside</button>
            {menu && createPortal(<button type="button" onClick={() => setMenu(false)}>menu item</button>, document.body)}
            {menu && <button type="button" onClick={() => setMenu(false)}>removes itself</button>}
        </div>
    );
};

const setup = () => {
    const onOutsideClick = vi.fn();
    const view = render(<><button type="button">outside</button><Box onOutsideClick={onOutsideClick} /></>);
    return { onOutsideClick, ...view };
};
const press = (name: string) => {
    const target = screen.getByText(name);
    fireEvent.pointerDown(target);
    fireEvent.click(target);
};

afterEach(() => document.querySelectorAll('[data-extra]').forEach(node => node.remove()));

describe('useOutsideClick', () => {
    it('fires once for a click outside, and for one made with the keyboard', () => {
        const { onOutsideClick } = setup();
        press('outside');
        expect(onOutsideClick).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByText('outside'));
        expect(onOutsideClick).toHaveBeenCalledTimes(2);
    });

    it('waits for the click: a press alone, such as a scroll, does nothing', () => {
        const { onOutsideClick } = setup();
        fireEvent.pointerDown(screen.getByText('outside'));
        fireEvent.touchStart(screen.getByText('outside'));
        fireEvent.mouseDown(screen.getByText('outside'));
        expect(onOutsideClick).not.toHaveBeenCalled();
    });

    it.each(['inside', 'removes itself', 'menu item'])('ignores "%s"', name => {
        const { onOutsideClick } = setup();
        press(name);
        expect(onOutsideClick).not.toHaveBeenCalled();
        press('outside');
        expect(onOutsideClick).toHaveBeenCalledTimes(1);
    });

    it('ignores a portal item chosen with the keyboard, which sends no press', () => {
        const { onOutsideClick } = setup();
        fireEvent.click(screen.getByText('menu item'));
        expect(onOutsideClick).not.toHaveBeenCalled();
    });

    it('ignores a drag that starts inside, once', () => {
        const { onOutsideClick } = setup();
        fireEvent.pointerDown(screen.getByText('inside'));
        fireEvent.click(document.body);
        expect(onOutsideClick).not.toHaveBeenCalled();
        fireEvent.click(document.body);
        expect(onOutsideClick).toHaveBeenCalledTimes(1);
    });

    it('ignores a click that closes a dialog, and one on a toast', () => {
        const { onOutsideClick } = setup();
        const add = (html: string) => {
            document.body.insertAdjacentHTML('beforeend', html);
            return document.body.lastElementChild as HTMLElement;
        };
        const dialog = add('<div data-extra role="dialog" aria-modal="true">dialog</div>');
        dialog.addEventListener('click', () => dialog.remove());
        fireEvent.click(dialog);
        fireEvent.click(add('<div data-extra class="MuiSnackbar-root">Saved</div>'));
        expect(onOutsideClick).not.toHaveBeenCalled();
        press('outside');
        expect(onOutsideClick).toHaveBeenCalledTimes(1);
    });

    it('stops with the element', () => {
        const { onOutsideClick, unmount } = setup();
        unmount();
        fireEvent.click(document.body);
        expect(onOutsideClick).not.toHaveBeenCalled();
    });
});
