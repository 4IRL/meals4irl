import { Pencil } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';

import AmountFields from '@/components/MealPlanner/RecipeLine/AmountFields';
import { primaryButtonClasses, secondaryButtonClasses } from '@/components/shared/buttonStyles';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { EditLine, lineText, lineUnits } from '@/lib/recipeLineEdit';
import {
    EditStep, insertMention, lineOf, lostMentions, Mention, mentionError, mentionsOf, mentionText, mentionUnit, setStepText, stepError, stepText
} from '@/lib/recipeStepEdit';

import { stepRowId } from './lineIds';
import MoveButtons from './MoveButtons';

type StepRowProps = {
    step: EditStep;
    lines: EditLine[];
    index: number;
    count: number;
    open: boolean;
    isChanged: boolean;
    // Show what is wrong even while the row is closed (after a refused Save).
    showError: boolean;
    onOpen: (open: boolean) => void;
    onEdit: (change: (step: EditStep) => EditStep) => void;
    onEditMention: (mention: Mention, patch: { qty?: string; unit?: string }) => void;
    // False when there is nothing on one side of the place.
    onSplit: (place: number) => boolean;
    onMove: (by: -1 | 1) => void;
    onRemove: () => void;
};

// One step: a row with its move buttons, which opens to edit the step as plain text.
const StepRow = ({
    step, lines, index, count, open, isChanged, showError, onOpen, onEdit, onEditMention, onSplit, onMove, onRemove
}: StepRowProps) => {
    const fieldId = useId();
    const textRef = useRef<HTMLTextAreaElement>(null);
    // Where to put the cursor once the text has changed.
    const caretRef = useRef<number | null>(null);
    const [panel, setPanel] = useState<'mention' | 'amounts' | null>(null);
    const [hint, setHint] = useState<string>('');
    const name = `step ${index + 1}`;
    const text = stepText(step, lines);
    const mentions = mentionsOf(step);
    const error = stepError(step, lines);
    const lost = lostMentions(step).map(mention => `“${mentionText(mention.from ?? mention, lines)}”`);
    const warning = lost.length > 0
        ? `No longer linked to the ingredient list: ${lost.join(', ')}. Mention it again if the step still uses it.` : '';
    const pickable = lines.filter(line => line.ingredient);
    const showAmounts = panel === 'amounts' || (showError && mentions.some(mention => mentionError(mention, lines)));

    useLayoutEffect(() => {
        const caret = caretRef.current;
        caretRef.current = null;
        if (caret === null || !textRef.current) return;
        textRef.current.focus();
        textRef.current.setSelectionRange(caret, caret);
    });

    // The end, until the user has put the cursor somewhere: browsers differ on where it starts.
    const placedRef = useRef(false);
    const selection = (): [number, number] => {
        const field = textRef.current;
        return field && placedRef.current ? [field.selectionStart, field.selectionEnd] : [text.length, text.length];
    };

    const toggle = () => {
        setPanel(null);
        setHint('');
        placedRef.current = false;
        onOpen(!open);
    };
    const finish = () => {
        toggle();
        document.getElementById(stepRowId(step.key))?.focus();
    };

    const write = (next: string) => {
        setHint('');
        onEdit(current => setStepText(current, lines, next));
    };

    const mention = (line: number) => {
        const inserted = insertMention(step, lines, line, ...selection());
        caretRef.current = inserted.caret;
        placedRef.current = true;
        setPanel(null);
        setHint('');
        onEdit(() => inserted.step);
    };

    const split = () => {
        const [place] = selection();
        setHint(onSplit(place) ? '' : 'Put the cursor in the text where the next step should start, then press Split.');
    };

    return (
        <li className="rounded-lg border border-gray-600 bg-gray-900/40 wrap-anywhere">
            {/* With large text the move buttons go below, or the words would have no room. */}
            <div className="flex flex-wrap items-center">
                <button
                    type="button"
                    id={stepRowId(step.key)}
                    aria-expanded={open}
                    aria-controls={open ? `${fieldId}-editor` : undefined}
                    className="flex grow shrink basis-40 min-w-0 min-h-12 items-center gap-3 px-3 py-2 rounded-lg bg-transparent text-left hover:bg-gray-700"
                    onClick={toggle}
                >
                    <Pencil size={16} className="shrink-0 text-gray-400" aria-hidden="true" />
                    <span className="min-w-0">
                        <span className="block text-sm text-gray-400">{`Step ${index + 1}`}</span>
                        {!open && (
                            <span className="block whitespace-pre-wrap">
                                {step.content.map((segment, position) => (segment.t === 'ref'
                                    ? <span key={position} className="rounded bg-indigo-900 px-1">{mentionText(segment, lines)}</span>
                                    : segment.t === 'text' && <span key={position}>{segment.v}</span>))}
                            </span>
                        )}
                        {isChanged && <span className="block text-sm text-indigo-300">Not saved yet</span>}
                    </span>
                </button>
                <MoveButtons row={stepRowId(step.key)} name={name} index={index} count={count} onMove={onMove} />
            </div>
            {warning && !open && <p className="px-3 pb-2 text-sm text-yellow-400">{warning}</p>}
            {showError && error && !open && <p className="px-3 pb-2 text-sm text-red-400">{error}</p>}
            {open && (
                <div id={`${fieldId}-editor`} role="group" aria-label={`Edit ${name}`} className="flex flex-col gap-3 border-t border-gray-600 p-3">
                    <div>
                        <label htmlFor={`${fieldId}-text`} className={labelClasses}>{`Text of ${name}`}</label>
                        <textarea
                            ref={textRef}
                            id={`${fieldId}-text`}
                            className={`${inputClasses} field-sizing-content min-h-24 max-h-80`}
                            rows={Math.min(8, Math.floor(text.length / 30) + 2)}
                            value={text}
                            // A step just added: there is nothing to do but write it.
                            autoFocus={step.content.length === 0}
                            aria-describedby={`${fieldId}-hint`}
                            aria-invalid={showError && error !== null}
                            onFocus={() => { placedRef.current = true; }}
                            onChange={event => write(event.target.value)}
                        />
                        <div id={`${fieldId}-hint`} className="text-sm text-gray-300">
                            {mentions.length > 0 && (
                                <p>{`From the ingredient list: ${mentions.map(each => mentionText(each, lines)).join(', ')}.`}</p>
                            )}
                            <p role="status" className="text-yellow-400">{warning}</p>
                            <p role="status" className="text-yellow-400">{hint}</p>
                        </div>
                        {showError && error && <p role="alert" className="text-sm text-red-400">{error}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {pickable.length > 0 && (
                            <button
                                type="button"
                                aria-expanded={panel === 'mention'}
                                className={secondaryButtonClasses}
                                onClick={() => setPanel(panel === 'mention' ? null : 'mention')}
                            >
                                Mention an ingredient
                            </button>
                        )}
                        {mentions.length > 0 && (
                            <button
                                type="button"
                                aria-expanded={showAmounts}
                                className={secondaryButtonClasses}
                                onClick={() => setPanel(panel === 'amounts' ? null : 'amounts')}
                            >
                                Amounts
                            </button>
                        )}
                        <button type="button" aria-label={`Split ${name} at the cursor`} className={secondaryButtonClasses} onClick={split}>
                            Split
                        </button>
                    </div>
                    {panel === 'mention' && (
                        <div role="group" aria-label="Ingredient to mention">
                            <p className="mb-2 text-sm text-gray-300">Goes in at the cursor, or in place of the words you selected.</p>
                            <div className="flex flex-wrap gap-2">
                                {pickable.map(line => (
                                    <button key={line.key} type="button" className={`${secondaryButtonClasses} max-w-full`} onClick={() => mention(line.key)}>
                                        <span className="min-w-0">{lineText(line)}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                    {showAmounts && mentions.map((each, position) => {
                        const line = lineOf(lines, each);
                        const whole = line?.qty.trim() ? `, ${lineText(line)}` : '';
                        return (
                            <div
                                key={position}
                                role="group"
                                aria-label={`Amount of ${line?.ingredient?.name ?? 'ingredient'} in ${name}`}
                                className="flex flex-col gap-2 border-l-2 border-gray-600 pl-3"
                                // Enter closes the step; it must not save the recipe.
                                onKeyDown={event => {
                                    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
                                    event.preventDefault();
                                    finish();
                                }}
                            >
                                <p className="font-medium">{line?.ingredient?.name}</p>
                                <AmountFields
                                    qty={each.qty}
                                    unit={each.unit}
                                    units={lineUnits({ ...each, unit: mentionUnit(each, lines) })}
                                    error={mentionError(each, lines)}
                                    // An amount starts in the line's unit; one that is typed anew keeps its own.
                                    onQtyChange={qty => onEditMention(each, { qty, unit: qty.trim() ? mentionUnit(each, lines) : each.unit })}
                                    onUnitChange={unit => onEditMention(each, { unit })}
                                />
                                <p className="text-sm text-gray-300">{`Empty: the whole amount${whole}.`}</p>
                            </div>
                        );
                    })}
                    <div className="flex flex-wrap justify-between gap-2">
                        <button type="button" aria-label={`Remove ${name}`} className={secondaryButtonClasses} onClick={onRemove}>Remove</button>
                        <button type="button" className={primaryButtonClasses} onClick={finish}>Done</button>
                    </div>
                </div>
            )}
        </li>
    );
};

export default StepRow;
