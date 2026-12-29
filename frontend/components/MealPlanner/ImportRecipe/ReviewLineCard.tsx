import { useId } from 'react';
import { X } from 'lucide-react';

import { ingredientLineUnitOptions } from '@/assets/constants';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { unitLabel } from '@/lib/format';
import {
    canConvert,
    chooseAmount,
    draftMeasures,
    dropQualifier,
    editLine,
    extraQualifiers,
    ingredientText,
    lineAmountAnchor,
    lineAmountError,
    lineAnchor,
    lineName,
    ReviewLine,
    ReviewState,
    unmatchedReason
} from '@/lib/recipeDraft';
import type { Ingredient } from '@/types/MealPlanTypes';

import ConfirmToggle from './ConfirmToggle';
import FlagNotice from './FlagNotice';
import IngredientMatcher from './IngredientMatcher';
import { cardClasses, iconButtonClasses, openItemClasses, secondaryButtonClasses, settledItemClasses } from './reviewStyles';
import type { UpdateReview } from './_ImportRecipe';

type ReviewLineCardProps = {
    line: ReviewLine;
    number: number;
    review: ReviewState;
    catalog: Ingredient[];
    update: UpdateReview;
    onRemove: () => void;
};

const ReviewLineCard = ({ line, number, review, catalog, update, onRemove }: ReviewLineCardProps) => {
    const fieldId = useId();
    const { ingredient } = line;
    const flags = review.flags.filter(({ place }) => place.kind === 'line' && place.key === line.key);
    const measures = draftMeasures(line.draft);
    const amountError = lineAmountError(line);
    const extras = extraQualifiers(line);
    const stored = ingredient && catalog.find(candidate => candidate.id === ingredient.id);
    const { unit: primaryUnit, alt } = line.draft;
    const convertible = Boolean(stored && primaryUnit && alt?.unit && canConvert(stored, primaryUnit, alt.unit));
    const unusedAmount = line.useAlt ? measures.primary : measures.alt;

    return (
        <li className={cardClasses}>
            <div className="flex items-start gap-2 mb-3">
                <div className="flex-1 min-w-0">
                    <h4 className="font-bold">{`${number}. ${lineName(line)}`}</h4>
                    <p className="text-sm text-gray-400">{`Recipe says: ${line.draft.raw}`}</p>
                </div>
                <button
                    type="button"
                    aria-label={`Remove ingredient ${number}: ${lineName(line)}`}
                    className={iconButtonClasses}
                    onClick={onRemove}
                >
                    <X size={20} aria-hidden="true" />
                </button>
            </div>

            <div className="flex flex-col gap-3">
                {flags.map(flag => <FlagNotice key={flag.key} flag={flag} review={review} update={update} />)}

                <div
                    id={lineAnchor(line.key)}
                    tabIndex={-1}
                    role="group"
                    aria-label={`Ingredient ${number} match`}
                    className={ingredient ? '' : openItemClasses}
                >
                    {ingredient ? (
                        <>
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="flex-1 min-w-32">
                                    {ingredient.id === null ? 'New ingredient: ' : 'Matched to: '}
                                    <span className="font-medium">{ingredientText(ingredient)}</span>
                                </p>
                                <button
                                    type="button"
                                    aria-label={`Change the match of ingredient ${number}`}
                                    className={secondaryButtonClasses}
                                    onClick={() => update(state => editLine(state, line.key, { ingredient: null }))}
                                >
                                    Change
                                </button>
                            </div>
                            {extras.length > 0 && (
                                <>
                                    <p className="mt-2 text-sm text-gray-300">Also kept in the prep note:</p>
                                    <ul>
                                        {extras.map(extra => (
                                            <li key={extra} className="flex flex-wrap items-center gap-2 mt-1">
                                                <span className="min-w-0">{extra}</span>
                                                <button
                                                    type="button"
                                                    aria-label={`Remove ${extra}`}
                                                    className={secondaryButtonClasses}
                                                    onClick={() => update(state => dropQualifier(
                                                        state, line.key, line.qualifiers.indexOf(extra), false, catalog))}
                                                >
                                                    Remove
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                        </>
                    ) : (
                        <>
                            <p className="mb-3 text-sm">
                                {unmatchedReason(review, line.key) ?? 'Not matched to one of your ingredients yet.'}
                            </p>
                            <IngredientMatcher line={line} catalog={catalog} update={update} />
                        </>
                    )}
                </div>

                <div
                    id={lineAmountAnchor(line.key)}
                    tabIndex={-1}
                    role="group"
                    aria-label={`Ingredient ${number} amount`}
                    className="flex flex-col gap-3"
                >
                    {line.draft.alt && (
                        <fieldset className={line.amountConfirmed ? settledItemClasses : openItemClasses}>
                            <legend className="sr-only">{`Amount to store for ingredient ${number}`}</legend>
                            <p className="mb-1 text-sm">The recipe gives two amounts. Which one is stored?</p>
                            {[{ useAlt: false, text: measures.primary }, { useAlt: true, text: measures.alt }].map(option => (
                                <label key={String(option.useAlt)} className="flex items-center gap-3 min-h-12">
                                    <input
                                        type="radio"
                                        name={`${fieldId}-measure`}
                                        className="h-5 w-5"
                                        checked={line.useAlt === option.useAlt}
                                        onChange={() => update(state => chooseAmount(state, line.key, option.useAlt))}
                                    />
                                    {option.text}
                                </label>
                            ))}
                            <p className="mb-2 text-sm text-gray-300">
                                {`${unusedAmount} is not saved${convertible ? '; the recipe can still convert to it' : ''}.`}
                            </p>
                            <ConfirmToggle
                                confirmed={line.amountConfirmed}
                                onChange={amountConfirmed => update(state => amountConfirmed
                                    ? chooseAmount(state, line.key, line.useAlt)
                                    : editLine(state, line.key, { amountConfirmed: false }))}
                                subject={`store ${line.useAlt ? measures.alt : measures.primary} for ingredient ${number}`}
                            />
                        </fieldset>
                    )}
                    <div className="flex flex-wrap gap-3">
                        <div className="flex-1 min-w-24">
                            <label htmlFor={`${fieldId}-qty`} className={labelClasses}>Amount</label>
                            <input
                                id={`${fieldId}-qty`}
                                type="text"
                                className={`${inputClasses} min-h-12`}
                                value={line.qty}
                                aria-invalid={amountError !== null}
                                aria-describedby={amountError ? `${fieldId}-amount-error` : undefined}
                                onChange={event => { const qty = event.target.value; update(state => editLine(state, line.key, { qty })); }}
                            />
                        </div>
                        <div className="flex-1 min-w-24">
                            <label htmlFor={`${fieldId}-unit`} className={labelClasses}>Unit</label>
                            <select
                                id={`${fieldId}-unit`}
                                className={`${inputClasses} min-h-12`}
                                value={line.unit}
                                onChange={event => {
                                    // The select only offers these values.
                                    const unit = event.target.value as ReviewLine['unit'];
                                    update(state => editLine(state, line.key, { unit }));
                                }}
                            >
                                <option value="">—</option>
                                {ingredientLineUnitOptions.map(unit => (
                                    <option key={unit} value={unit}>{unitLabel(unit)}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    {amountError && (
                        <p id={`${fieldId}-amount-error`} role="alert" className="text-sm text-red-400">{amountError}</p>
                    )}
                </div>

                <div>
                    <label htmlFor={`${fieldId}-modifiers`} className={labelClasses}>Prep note (optional)</label>
                    <input
                        id={`${fieldId}-modifiers`}
                        type="text"
                        className={`${inputClasses} min-h-12`}
                        value={line.modifiers}
                        onChange={event => { const modifiers = event.target.value; update(state => editLine(state, line.key, { modifiers })); }}
                    />
                </div>
            </div>
        </li>
    );
};

export default ReviewLineCard;
