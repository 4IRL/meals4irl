import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import ConfirmDialog from '@/components/shared/ConfirmDialog';

type Overrides = Partial<{ open: boolean; loading: boolean; confirmDisabled: boolean; cancelLabel: string }>;

function renderDialog(overrides: Overrides = {}) {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
        <ConfirmDialog
            open={overrides.open ?? true}
            title="Archive item?"
            confirmLabel="Archive"
            cancelLabel={overrides.cancelLabel}
            onConfirm={onConfirm}
            onCancel={onCancel}
            loading={overrides.loading}
            confirmDisabled={overrides.confirmDisabled}
        >
            <p>It can be restored later.</p>
        </ConfirmDialog>
    );
    return { onConfirm, onCancel };
}

describe('ConfirmDialog', () => {
    it('renders nothing when closed', () => {
        renderDialog({ open: false });
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(screen.queryByText('Archive item?')).not.toBeInTheDocument();
    });

    it('renders a modal dialog labelled by its title, with the body and buttons', () => {
        renderDialog();
        const dialog = screen.getByRole('alertdialog', { name: 'Archive item?' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(screen.getByText('It can be restored later.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
        // cancelLabel defaults to "Cancel".
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('uses a custom cancel label', () => {
        renderDialog({ cancelLabel: 'Skip' });
        expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    });

    it('focuses the confirm button when it opens', () => {
        renderDialog();
        expect(screen.getByRole('button', { name: 'Archive' })).toHaveFocus();
    });

    it('calls onConfirm from the confirm button and onCancel from the cancel button', () => {
        const { onConfirm, onCancel } = renderDialog();
        fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onCancel).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('cancels on Escape and on a backdrop click, but not on a click inside the panel', () => {
        const { onCancel } = renderDialog();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onCancel).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByText('It can be restored later.'));
        expect(onCancel).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('confirm-dialog-backdrop'));
        expect(onCancel).toHaveBeenCalledTimes(2);
    });

    it('disables both buttons and ignores Escape and the backdrop while loading', () => {
        const { onConfirm, onCancel } = renderDialog({ loading: true });
        const confirm = screen.getByRole('button', { name: 'Archive' });
        const cancel = screen.getByRole('button', { name: 'Cancel' });
        expect(confirm).toBeDisabled();
        expect(cancel).toBeDisabled();
        fireEvent.click(confirm);
        fireEvent.click(cancel);
        fireEvent.keyDown(window, { key: 'Escape' });
        fireEvent.click(screen.getByTestId('confirm-dialog-backdrop'));
        expect(onConfirm).not.toHaveBeenCalled();
        expect(onCancel).not.toHaveBeenCalled();
    });

    it('disables only the confirm button when confirmDisabled is set', () => {
        const { onConfirm } = renderDialog({ confirmDisabled: true });
        expect(screen.getByRole('button', { name: 'Archive' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
        expect(onConfirm).not.toHaveBeenCalled();
    });
});
