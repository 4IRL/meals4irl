import { ChevronDown, ChevronUp, Pencil } from 'lucide-react';
import { useId, useState } from 'react';

import AmountFields from '@/components/MealPlanner/RecipeLine/AmountFields';
import IngredientPicker from '@/components/MealPlanner/RecipeLine/IngredientPicker';
import { iconButtonClasses, primaryButtonClasses, secondaryButtonClasses } from '@/components/shared/buttonStyles';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { ingredientText } from '@/lib/recipeDraft';
import { EditLine, editedLineName, isLineChanged, lineError, LinePatch, lineText, lineUnits, ownLineError, StepUse } from '@/lib/recipeLineEdit';
import type { Ingredient } from '@/types/MealPlanTypes';

import { moveId, rowId } from './lineIds';
import SubstituteFields from './SubstituteFields';

type IngredientLineRowProps = {
    line: EditLine;
    index: number;
    count: number;
    open: boolean;
    // Show what is wrong even while the row is closed (after a refused Save).
    showError: boolean;
    uses: StepUse[];
    catalog: Ingredient[];
    onOpen: (open: boolean) => void;
    onEdit: (patch: LinePatch) => void;
    onMove: (by: -1 | 1) => void;
    onRemove: () => void;
};

const stepText = ({ number, words }: StepUse): string => (words ? `Step ${number} (“${words}”)` : `Step ${number}`);

// One ingredient line: a row with its move buttons, which opens to edit the line.
const IngredientLineRow = ({
    line, index, count, open, showError, uses, catalog, onOpen, onEdit, onMove, onRemove
}: IngredientLineRowProps) => {
    const fieldId = useId();
    const [picking, setPicking] = useState<boolean>(false);
    const [refused, setRefused] = useState<boolean>(false);
    const name = editedLineName(line);
    const error = lineError(line);
    const ownAmounts = uses.flatMap(use => use.amounts.map(amount => `step ${use.number} keeps its own ${amount}`));

    const finish = () => {
        onOpen(false);
        document.getElementById(rowId(line.key))?.focus();
    };

    const renderMove = (by: -1 | 1) => {
        const possible = by === 1 ? index < count - 1 : index > 0;
        const Icon = by === 1 ? ChevronDown : ChevronUp;
        return (
            <button
                type="button"
                id={moveId(line.key, by)}
                // With the amount, since one ingredient can be on two lines.
                aria-label={`Move ${lineText(line)} ${by === 1 ? 'down' : 'up'}`}
                // Not `disabled`: a line that reaches the end would drop the keyboard's focus.
                aria-disabled={!possible}
                className={`${iconButtonClasses} aria-disabled:opacity-30`}
                onClick={() => { if (possible) onMove(by); }}
            >
                <Icon size={20} aria-hidden="true" />
            </button>
        );
    };

    return (
        <li className="rounded-lg border border-gray-600 bg-gray-900/40 wrap-anywhere">
            <div className="flex items-center">
                <button
                    type="button"
                    id={rowId(line.key)}
                    aria-expanded={open}
                    aria-controls={open ? `${fieldId}-editor` : undefined}
                    className="flex flex-1 min-w-0 min-h-12 items-center gap-3 px-3 py-2 rounded-lg bg-transparent text-left hover:bg-gray-700"
                    onClick={() => { setPicking(false); setRefused(false); onOpen(!open); }}
                >
                    <Pencil size={16} className="shrink-0 text-gray-400" aria-hidden="true" />
                    <span className="min-w-0">
                        <span className="block">{lineText(line)}</span>
                        {line.modifiers.trim() && <span className="block truncate text-sm text-gray-400">{line.modifiers}</span>}
                        {isLineChanged(line) && (
                            <span className="block text-sm text-indigo-300">{line.stored ? 'Changed' : 'New'}, not saved yet</span>
                        )}
                    </span>
                </button>
                {renderMove(-1)}
                {renderMove(1)}
            </div>
            {line.notice && <p className="px-3 pb-2 text-sm text-yellow-400">{line.notice}</p>}
            {showError && error && !open && <p className="px-3 pb-2 text-sm text-red-400">{error}</p>}
            {open && (
                <div id={`${fieldId}-editor`} role="group" aria-label={`Edit ${name}`} className="flex flex-col gap-3 border-t border-gray-600 p-3">
                    <div className="flex flex-col gap-3">
                        {line.ingredient && (
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="flex-1 min-w-32">
                                    {line.ingredient.id === null ? 'New ingredient: ' : 'Ingredient: '}
                                    <span className="font-medium">{ingredientText(line.ingredient)}</span>
                                </p>
                                <button
                                    type="button"
                                    aria-label={picking ? `Keep ${name}` : `Change the ingredient ${name}`}
                                    className={secondaryButtonClasses}
                                    onClick={() => setPicking(!picking)}
                                >
                                    {picking ? 'Keep' : 'Change'}
                                </button>
                            </div>
                        )}
                        {(picking || !line.ingredient) && (
                            // Enter picks an option; it must not submit the recipe form.
                            <div
                                className="flex flex-col gap-3"
                                onKeyDown={event => {
                                    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
                                }}
                            >
                                <IngredientPicker
                                    catalog={catalog}
                                    autoFocus
                                    onPick={ingredient => {
                                        onEdit({ ingredient });
                                        setPicking(false);
                                        // The picker is gone, so focus moves on to the next field.
                                        document.getElementById(`${fieldId}-qty`)?.focus();
                                    }}
                                />
                            </div>
                        )}
                        {showError && !line.ingredient && <p role="alert" className="text-sm text-red-400">{error}</p>}
                    </div>
                    <div
                        className="flex flex-col gap-3"
                        onKeyDown={event => {
                            if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
                            event.preventDefault();
                            finish();
                        }}
                    >
                        <AmountFields
                            qty={line.qty}
                            unit={line.unit}
                            units={lineUnits(line)}
                            error={line.ingredient ? ownLineError(line) : null}
                            qtyId={`${fieldId}-qty`}
                            onQtyChange={qty => onEdit({ qty })}
                            onUnitChange={unit => onEdit({ unit })}
                        />
                        <div>
                            <label htmlFor={`${fieldId}-modifiers`} className={labelClasses}>Prep note (optional)</label>
                            <input
                                id={`${fieldId}-modifiers`}
                                type="text"
                                className={`${inputClasses} min-h-12`}
                                value={line.modifiers}
                                onChange={event => onEdit({ modifiers: event.target.value })}
                            />
                        </div>
                    </div>
                    {line.ingredient && (
                        <SubstituteFields
                            line={line}
                            catalog={catalog}
                            onChange={substitutes => onEdit({ substitutes })}
                            onEnter={finish}
                        />
                    )}
                    {ownAmounts.length > 0 && (
                        <p className="text-sm text-gray-300">{`A new amount here does not reach the steps: ${ownAmounts.join(', ')}.`}</p>
                    )}
                    {refused && uses.length > 0 && (
                        <p role="alert" className="text-sm text-red-400">
                            {`${uses.map(stepText).join(' and ')} ${uses.length === 1 ? 'uses' : 'use'} ${name}, so it can’t be removed. `
                                + 'You can change its ingredient or amount instead.'}
                        </p>
                    )}
                    <div className="flex flex-wrap justify-between gap-2">
                        <button
                            type="button"
                            aria-label={`Remove ${name}`}
                            className={secondaryButtonClasses}
                            onClick={() => { if (uses.length > 0) setRefused(true); else onRemove(); }}
                        >
                            Remove
                        </button>
                        <button type="button" className={primaryButtonClasses} onClick={finish}>Done</button>
                    </div>
                </div>
            )}
        </li>
    );
};

export default IngredientLineRow;
