import { useId } from 'react';

import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { unitLabel } from '@/lib/format';

type AmountFieldsProps = {
    qty: string;
    unit: string;
    units: readonly string[];
    error: string | null;
    qtyId?: string;
    onQtyChange: (qty: string) => void;
    onUnitChange: (unit: string) => void;
};

// A recipe line's amount and unit. Shared by the import review and the saved recipe's editor.
const AmountFields = ({ qty, unit, units, error, qtyId, onQtyChange, onUnitChange }: AmountFieldsProps) => {
    const fieldId = useId();
    return (
        <>
            <div className="flex flex-wrap gap-3">
                <div className="flex-1 min-w-24">
                    <label htmlFor={qtyId ?? `${fieldId}-qty`} className={labelClasses}>Amount</label>
                    <input
                        id={qtyId ?? `${fieldId}-qty`}
                        type="text"
                        className={`${inputClasses} min-h-12`}
                        value={qty}
                        aria-invalid={error !== null}
                        aria-describedby={error ? `${fieldId}-amount-error` : undefined}
                        onChange={event => onQtyChange(event.target.value)}
                    />
                </div>
                <div className="flex-1 min-w-24">
                    <label htmlFor={`${fieldId}-unit`} className={labelClasses}>Unit</label>
                    <select
                        id={`${fieldId}-unit`}
                        className={`${inputClasses} min-h-12`}
                        value={unit}
                        onChange={event => onUnitChange(event.target.value)}
                    >
                        <option value="">—</option>
                        {units.map(option => (
                            <option key={option} value={option}>{unitLabel(option)}</option>
                        ))}
                    </select>
                </div>
            </div>
            {error && (
                <p id={`${fieldId}-amount-error`} role="alert" className="text-sm text-red-400">{error}</p>
            )}
        </>
    );
};

export default AmountFields;
