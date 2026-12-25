import { FormEvent, useEffect, useId, useRef, useState } from 'react';

import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { formatQty, unitLabel } from '@/lib/format';
import { LINE_QTY_ERROR, parseLineQty } from '@/lib/groceries';
import { GroceryListItem } from '@/types/MealPlanTypes';

type GroceryQtyFormProps = {
    line: GroceryListItem;
    // Some request of the tab is in flight: the buttons wait, but the field
    // stays usable, so another line's request never closes the keyboard.
    locked: boolean;
    // Returns the error message, or null on success (the caller then unmounts this).
    onSave: (qty: number) => Promise<string | null>;
    onCancel: () => void;
};

const TAP_TARGET = 'min-h-12 min-w-12';

// The inline quantity editor of one grocery line. The unit is fixed.
const GroceryQtyForm = ({ line, locked, onSave, onCancel }: GroceryQtyFormProps) => {
    const inputId = useId();
    const errorId = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const [qty, setQty] = useState<string>(formatQty(line.qty));
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState<boolean>(false);

    useEffect(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
    }, []);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (locked) return;
        const parsedQty = parseLineQty(qty);
        if (parsedQty === null) {
            setError(LINE_QTY_ERROR);
            return;
        }
        setError(null);
        setSaving(true);
        const failure = await onSave(parsedQty);
        setSaving(false);
        setError(failure);
    };

    const label = line.product_id !== null ? 'Containers' : `Quantity (${unitLabel(line.unit ?? 'ea')})`;

    return (
        <form
            noValidate
            className="flex flex-wrap items-end gap-2"
            onSubmit={handleSubmit}
            onKeyDown={event => {
                if (event.key === 'Escape' && !saving) onCancel();
            }}
        >
            <div className="w-28">
                <label htmlFor={inputId} className={labelClasses}>{label}</label>
                <input
                    ref={inputRef}
                    id={inputId}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    className={`${inputClasses} min-h-12`}
                    value={qty}
                    readOnly={saving}
                    aria-invalid={error !== null}
                    aria-describedby={error !== null ? errorId : undefined}
                    onChange={event => {
                        setQty(event.target.value);
                        setError(null);
                    }}
                />
            </div>
            <button
                type="submit"
                disabled={locked}
                className={`${TAP_TARGET} px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40`}
            >
                Save
            </button>
            <button
                type="button"
                disabled={saving}
                className={`${TAP_TARGET} px-4 rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-40`}
                onClick={onCancel}
            >
                Cancel
            </button>
            {error !== null && (
                <p id={errorId} role="alert" className="basis-full text-red-400 text-sm [overflow-wrap:anywhere]">
                    {error}
                </p>
            )}
        </form>
    );
};

export default GroceryQtyForm;
