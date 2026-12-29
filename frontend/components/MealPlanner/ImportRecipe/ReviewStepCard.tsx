import { useId, useState } from 'react';
import { X } from 'lucide-react';

import { iconButtonClasses, secondaryButtonClasses } from '@/components/shared/buttonStyles';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { unitLabel } from '@/lib/format';
import {
    appendRef,
    confirmRef,
    isRefValid,
    lineAmountText,
    lineName,
    refAmountText,
    refAnchor,
    ReviewLine,
    ReviewRef,
    ReviewState,
    ReviewStep,
    setRefAmount,
    setStepText,
    stepAnchor,
    unlinkRef
} from '@/lib/recipeDraft';

import ConfirmToggle from './ConfirmToggle';
import FlagNotice from './FlagNotice';
import { cardClasses, openItemClasses, settledItemClasses } from './reviewStyles';
import type { UpdateReview } from './_ImportRecipe';

// The amount one step uses of one ingredient, always in the ingredient line's own unit.
const RefAmount = ({ segment, line, stepNumber, update }: {
    segment: ReviewRef;
    line: ReviewLine;
    stepNumber: number;
    update: UpdateReview;
}) => {
    const fieldId = useId();
    const name = lineName(line);
    const valid = isRefValid(segment, line);
    const unit = line.unit === '' ? '' : unitLabel(line.unit);
    const settled = segment.confirmed && valid;
    return (
        <div id={refAnchor(segment.key)} tabIndex={-1} className={settled ? settledItemClasses : openItemClasses}>
            <p className="mb-2 text-sm">
                <span className="font-medium">{name}</span>
                {segment.written && `: the step says “${segment.written}”`}
            </p>
            {segment.whole ? (
                <p className="mb-2">{`Uses the whole amount${line.qty.trim() ? `, ${lineAmountText(line)}` : ''}.`}</p>
            ) : (
                <div className="mb-2">
                    <label htmlFor={`${fieldId}-qty`} className={labelClasses}>
                        {`Amount in this step${unit ? ` (${unit})` : ''}`}
                    </label>
                    <input
                        id={`${fieldId}-qty`}
                        type="text"
                        className={`${inputClasses} min-h-12`}
                        value={segment.qty}
                        aria-invalid={!valid}
                        aria-describedby={valid ? undefined : `${fieldId}-hint`}
                        onChange={event => { const qty = event.target.value; update(state => setRefAmount(state, segment.key, qty)); }}
                    />
                    {!valid && (
                        <p id={`${fieldId}-hint`} className="mt-1 text-sm text-yellow-200">
                            {unit
                                ? `Enter the amount in ${unit}, the unit of this ingredient.`
                                : 'Choose a unit for this ingredient first.'}
                        </p>
                    )}
                </div>
            )}
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    className={secondaryButtonClasses}
                    onClick={() => update(state => setRefAmount(state, segment.key, segment.whole ? '' : null))}
                >
                    {segment.whole ? 'Use part of it' : 'Use whole amount'}
                </button>
                <button
                    type="button"
                    className={secondaryButtonClasses}
                    onClick={() => update(state => unlinkRef(state, segment.key))}
                >
                    Keep as words
                </button>
                <ConfirmToggle
                    confirmed={settled}
                    disabled={!valid}
                    onChange={confirmed => update(state => confirmRef(state, segment.key, confirmed))}
                    subject={`${refAmountText(segment, line)} ${name} in step ${stepNumber}`}
                />
            </div>
        </div>
    );
};

type ReviewStepCardProps = {
    step: ReviewStep;
    number: number;
    review: ReviewState;
    update: UpdateReview;
    onRemove: () => void;
};

const ReviewStepCard = ({ step, number, review, update, onRemove }: ReviewStepCardProps) => {
    const fieldId = useId();
    const [editing, setEditing] = useState<boolean>(false);
    const flags = review.flags.filter(({ place }) => place.kind === 'step' && place.key === step.key);
    const lineOf = (segment: ReviewRef) => review.lines.find(line => line.key === segment.lineKey);
    const isEmpty = step.content.every(segment => segment.t === 'text' && !segment.v.trim());

    return (
        <li id={stepAnchor(step.key)} tabIndex={-1} className={cardClasses}>
            <div className="flex items-start gap-2 mb-2">
                <h4 className="flex-1 font-bold self-center">{`Step ${number}`}</h4>
                <button
                    type="button"
                    aria-label={`${editing ? 'Finish editing' : 'Edit'} step ${number}`}
                    className={secondaryButtonClasses}
                    onClick={() => setEditing(!editing)}
                >
                    {editing ? 'Done' : 'Edit'}
                </button>
                <button type="button" aria-label={`Remove step ${number}`} className={iconButtonClasses} onClick={onRemove}>
                    <X size={20} aria-hidden="true" />
                </button>
            </div>

            <p className="mb-3 whitespace-pre-wrap">
                {step.content.map(segment => {
                    if (segment.t === 'text') return <span key={segment.key}>{segment.v}</span>;
                    const line = lineOf(segment);
                    if (!line) return null;
                    return (
                        <span key={segment.key} className="rounded bg-indigo-900 px-1">
                            {`${refAmountText(segment, line)} ${lineName(line)}`.trim()}
                        </span>
                    );
                })}
            </p>
            {isEmpty && <p role="alert" className="mb-3 text-sm text-red-400">This step is empty. Write it or remove it.</p>}

            <div className="flex flex-col gap-3">
                {flags.map(flag => <FlagNotice key={flag.key} flag={flag} review={review} update={update} />)}
                {step.content.map((segment, index) => {
                    if (segment.t === 'text') {
                        return editing && (
                            <div key={segment.key}>
                                <label htmlFor={`${fieldId}-${segment.key}`} className="sr-only">
                                    {`Step ${number} text, part ${index + 1}`}
                                </label>
                                <textarea
                                    id={`${fieldId}-${segment.key}`}
                                    className={inputClasses}
                                    rows={Math.min(8, Math.floor(segment.v.length / 30) + 1)}
                                    value={segment.v}
                                    onChange={event => { const text = event.target.value; update(state => setStepText(state, segment.key, text)); }}
                                />
                            </div>
                        );
                    }
                    const line = lineOf(segment);
                    // Outside edit mode only the amounts to check show: those the step gave itself.
                    if (!line || !(editing || segment.written !== null || !segment.confirmed)) return null;
                    return <RefAmount key={segment.key} segment={segment} line={line} stepNumber={number} update={update} />;
                })}
                {editing && review.lines.length > 0 && (
                    <div>
                        <label htmlFor={`${fieldId}-add`} className={labelClasses}>Add an ingredient to the end of the step</label>
                        <select
                            id={`${fieldId}-add`}
                            className={`${inputClasses} min-h-12`}
                            value=""
                            onChange={event => { const lineKey = Number(event.target.value); update(state => appendRef(state, step.key, lineKey)); }}
                        >
                            <option value="" disabled>Choose…</option>
                            {review.lines.map(line => <option key={line.key} value={line.key}>{lineName(line)}</option>)}
                        </select>
                    </div>
                )}
            </div>
        </li>
    );
};

export default ReviewStepCard;
