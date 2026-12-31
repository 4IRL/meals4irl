import { ReactNode, useEffect, useId, useRef } from 'react';
import CircularProgress from '@mui/material/CircularProgress';

type ConfirmDialogProps = {
    open: boolean;
    title: string;
    children: ReactNode;
    confirmLabel: string;
    cancelLabel?: string;
    onConfirm: () => void;
    onCancel: () => void;
    // Blocks only the confirm button (e.g. nothing selected yet).
    confirmDisabled?: boolean;
    // The confirmed action is in flight: both buttons are disabled, and Escape
    // and backdrop clicks are ignored, so the dialog can't close mid-save.
    loading?: boolean;
};

// The in-app replacement for window.confirm. z-50 so it stacks above every
// modal in the app, including the full-screen ScanModal (z-30).
const ConfirmDialog = ({
    open,
    title,
    children,
    confirmLabel,
    cancelLabel = 'Cancel',
    onConfirm,
    onCancel,
    confirmDisabled = false,
    loading = false,
}: ConfirmDialogProps) => {
    const titleId = useId();
    const confirmRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (open) confirmRef.current?.focus();
    }, [open]);

    useEffect(() => {
        if (!open || loading) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onCancel();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [open, loading, onCancel]);

    if (!open) return null;

    return (
        <div
            data-testid="confirm-dialog-backdrop"
            className="fixed inset-0 p-4 bg-black/75 flex items-center justify-center z-50"
            onClick={event => {
                if (event.target === event.currentTarget && !loading) onCancel();
            }}
        >
            <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="bg-gray-800 text-white rounded-lg p-4 sm:p-6 w-full max-w-md border border-gray-700 max-h-full overflow-y-auto"
            >
                <h3 id={titleId} className="text-xl font-bold mb-4">{title}</h3>
                <div className="mb-6">{children}</div>
                <div className="flex flex-wrap justify-end gap-2">
                    <button
                        ref={confirmRef}
                        type="button"
                        disabled={loading || confirmDisabled}
                        className="min-h-12 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                        onClick={onConfirm}
                    >
                        {loading && <CircularProgress size={16} color="inherit" />}
                        {confirmLabel}
                    </button>
                    <button
                        type="button"
                        disabled={loading}
                        className="min-h-12 bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                        onClick={onCancel}
                    >
                        {cancelLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConfirmDialog;
