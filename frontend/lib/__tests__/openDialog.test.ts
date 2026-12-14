import { isModalDialogOpen } from '@/lib/openDialog';

const appendNode = (attributes: Record<string, string>): void => {
    const node = document.createElement('div');
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    document.body.appendChild(node);
};

afterEach(() => {
    document.body.replaceChildren();
});

describe('isModalDialogOpen', () => {
    it('is false on an empty body', () => {
        expect(isModalDialogOpen()).toBe(false);
    });

    it('is true with a modal dialog', () => {
        appendNode({ role: 'dialog', 'aria-modal': 'true' });
        expect(isModalDialogOpen()).toBe(true);
    });

    it('is true with a modal alertdialog', () => {
        appendNode({ role: 'alertdialog', 'aria-modal': 'true' });
        expect(isModalDialogOpen()).toBe(true);
    });

    it('is false with a dialog that is not aria-modal', () => {
        appendNode({ role: 'dialog' });
        expect(isModalDialogOpen()).toBe(false);
    });
});
