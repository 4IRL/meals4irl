import { FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import dayjs from 'dayjs';
import { X } from 'lucide-react';

import { APIError } from '@/api/baseAPI';
import { dailyNoteAPI } from '@/api/dailyNoteAPI';
import { iconButtonClasses, secondaryButtonClasses } from '@/components/shared/buttonStyles';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import SubmitButton from '@/components/shared/SubmitButton';
import { useVisibleViewport } from '@/hooks/useVisibleViewport';
import { newSaveId } from '@/lib/saveId';
import type { DailyNote } from '@/types/MealPlanTypes';

type DayNoteDialogProps = {
    day: Date;
    // The note as the server now has it, null for none.
    onStored: (note: DailyNote | null) => void;
    onClose: () => void;
};

const REFUSED_ERROR = 'The note was not saved. Your text is still here.';
const UNKNOWN_ERROR = 'The save got no answer, so the note may be stored or not. Your text is still here: save again to make sure.';
const UNREAD_CHANGE_ERROR = 'The note was changed since you opened it, and the new one could not be read. '
    + 'Your change is not saved; save again to try once more.';

// Adds, edits or clears the note of one date.
const DayNoteDialog = ({ day, onStored, onClose }: DayNoteDialogProps) => {
    // The note the text started from, null for none; undefined until it is read.
    const [shown, setShown] = useState<string | null | undefined>(undefined);
    const [text, setText] = useState('');
    const [loadError, setLoadError] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // The date held another note than `shown`, which is now that one.
    const [changed, setChanged] = useState(false);
    // The saves that got no answer: each may be stored or still arrive, until an answered save withdraws it.
    const [unanswered, setUnanswered] = useState<string[]>([]);
    const [asking, setAsking] = useState(false);
    const askedFromRef = useRef<Element | null>(null);
    const savingRef = useRef(false);
    const fieldRef = useRef<HTMLTextAreaElement>(null);
    const alertRef = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const fieldId = useId();
    const hintId = useId();
    const visible = useVisibleViewport();

    const isInDoubt = unanswered.length > 0;
    const isEdited = shown !== undefined && text.trim() !== (shown ?? '');

    // Read when it opens: the grid can be hours old on a kiosk, or have failed to load its notes.
    const load = useCallback(async () => {
        setLoadError(false);
        try {
            const note = await dailyNoteAPI.getDailyNoteByDay(day);
            setText(note?.notes ?? '');
            setShown(note?.notes ?? null);
        } catch {
            // BaseAPI has logged it.
            setLoadError(true);
        }
    }, [day]);
    useEffect(() => { load(); }, [load]);

    // Only for a new note: over one that is there, the keyboard would hide what the user came to read.
    const isNew = shown === null && !changed;
    useEffect(() => { if (isNew) fieldRef.current?.focus(); }, [isNew]);
    useEffect(() => { if (error || changed) alertRef.current?.scrollIntoView({ block: 'nearest' }); }, [error, changed, shown]);

    const save = async (startedFrom: string | null): Promise<void> => {
        const saveId = newSaveId();
        try {
            onStored(await dailyNoteAPI.setDailyNote(day, { notes: text, shown: startedFrom, saveId, withdraws: unanswered }));
            onClose();
        } catch (err) {
            if (!(err instanceof APIError) || err.status >= 500) {
                // No answer, or a server error that may come from the proxy.
                setUnanswered(ids => [...ids, saveId]);
                setError(UNKNOWN_ERROR);
                return;
            }
            if (err.status !== 409) {
                setError(REFUSED_ERROR);
                return;
            }
            setUnanswered([]);
            try {
                const note = await dailyNoteAPI.getDailyNoteByDay(day);
                setShown(note?.notes ?? null);
                setChanged(true);
            } catch {
                setError(UNREAD_CHANGE_ERROR);
            }
        }
    };

    const handleSubmit = async (event: FormEvent): Promise<void> => {
        event.preventDefault();
        if (savingRef.current || shown === undefined) return;
        if (!isEdited && !isInDoubt) {
            onClose();
            return;
        }
        savingRef.current = true;
        setSaving(true);
        setError(null);
        setChanged(false);
        try {
            await save(shown);
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    };

    const takeBack = () => {
        setAsking(false);
        const opener = askedFromRef.current;
        setTimeout(() => { if (opener instanceof HTMLElement) opener.focus(); });
    };

    const requestClose = () => {
        if (saving) return;
        // MUI keeps Escape from reaching the question's own listener.
        if (asking) takeBack();
        else if (isEdited || isInDoubt) {
            askedFromRef.current = document.activeElement;
            setAsking(true);
        } else onClose();
    };

    return (
        <Dialog
            open
            fullWidth
            maxWidth="sm"
            onClose={requestClose}
            aria-labelledby={titleId}
            slotProps={{
                paper: {
                    sx: {
                        backgroundColor: '#1f2937', // gray-800
                        backgroundImage: 'none',
                        color: 'white',
                        border: '1px solid #374151', // gray-700
                        borderRadius: '0.5rem',
                        mx: '16px',
                        width: 'calc(100% - 32px)',
                        ...(visible && { position: 'absolute', top: visible.top, my: '8px', maxHeight: visible.height - 16 }),
                    },
                },
            }}
        >
            <form className="min-h-0 overflow-y-auto p-4 sm:px-6" onSubmit={handleSubmit} noValidate>
                <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 id={titleId} className="min-w-0 text-xl font-bold wrap-anywhere">{`Note for ${dayjs(day).format('ddd M/D')}`}</h3>
                    <button type="button" aria-label="Close" className={iconButtonClasses} onClick={requestClose} disabled={saving}>
                        <X size={20} aria-hidden="true" />
                    </button>
                </div>

                {shown !== undefined ? (
                    <>
                        <label htmlFor={fieldId} className={labelClasses}>What is going on that day?</label>
                        <textarea
                            id={fieldId}
                            ref={fieldRef}
                            rows={4}
                            aria-describedby={hintId}
                            className={`${inputClasses} block`}
                            value={text}
                            readOnly={saving}
                            onChange={event => { setError(null); setText(event.target.value); }}
                        />
                        <p id={hintId} className="mt-1 text-sm text-gray-400">Everyone sees it. Save it empty to remove the note.</p>
                    </>
                ) : loadError ? (
                    <div className="flex flex-wrap items-center gap-2">
                        <p role="alert" className="text-red-400">Could not load the note.</p>
                        <button type="button" className="min-h-12 px-2 underline" onClick={load}>Retry</button>
                    </div>
                ) : (
                    <p className="text-gray-400">Loading the note…</p>
                )}

                <div ref={alertRef} role="alert" className="text-sm text-red-400 wrap-anywhere">
                    {error && <p className="mt-3">{error}</p>}
                    {changed && (
                        <div className="mt-3">
                            {shown === null ? (
                                <p>The note was removed since you opened it.</p>
                            ) : (
                                <>
                                    <p>The note was changed since you opened it. It now says:</p>
                                    <blockquote className="my-1 border-l-4 border-gray-600 pl-2 whitespace-pre-wrap text-white">{shown}</blockquote>
                                </>
                            )}
                            {isEdited && (
                                <p>{shown === null ? 'Your change is not saved. Save to add your text.' : 'Your change is not saved. Save to replace that note with yours.'}</p>
                            )}
                        </div>
                    )}
                </div>

                <div className="mt-4 flex flex-wrap justify-end gap-2">
                    {shown !== undefined && <SubmitButton loading={saving}>Save</SubmitButton>}
                    <button type="button" className={secondaryButtonClasses} onClick={requestClose} disabled={saving}>Cancel</button>
                </div>
            </form>

            <ConfirmDialog
                open={asking}
                title="Discard your changes?"
                confirmLabel="Discard"
                cancelLabel="Keep editing"
                onConfirm={onClose}
                onCancel={takeBack}
            >
                <p>
                    {isInDoubt
                        ? 'The last save got no answer, so it may be stored or not. Later changes are not saved.'
                        : 'The changes to this note have not been saved.'}
                </p>
            </ConfirmDialog>
        </Dialog>
    );
};

export default DayNoteDialog;
