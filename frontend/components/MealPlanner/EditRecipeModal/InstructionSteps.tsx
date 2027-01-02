import { Plus } from 'lucide-react';
import { useState } from 'react';

import { secondaryButtonClasses } from '@/components/shared/buttonStyles';
import type { EditLine } from '@/lib/recipeLineEdit';
import {
    addStep, editMention, editStep, EditStep, moveStep, nextStepKey, splitStep, stepsKey, stepText
} from '@/lib/recipeStepEdit';

import { ADD_STEP_ID, moveId, stepRowId } from './lineIds';
import StepRow from './StepRow';
import { useHeldPlace } from './useHeldPlace';

const HEADING_ID = 'recipe-steps-heading';

type InstructionStepsProps = {
    steps: EditStep[];
    lines: EditLine[];
    // The steps as stored, as they would be edited.
    stored: EditStep[];
    // The stored steps hold something the user has not seen, which saving replaces.
    isNews: boolean;
    openKey: number | null;
    showErrors: boolean;
    update: (change: (steps: EditStep[]) => EditStep[]) => void;
    onTakeStored: () => void;
    onOpen: (key: number | null) => void;
    onRemove: (key: number) => void;
};

// The recipe's steps, in order; one at a time is open for editing.
const InstructionSteps = ({
    steps, lines, stored, isNews, openKey, showErrors, update, onTakeStored, onOpen, onRemove
}: InstructionStepsProps) => {
    const [announcement, setAnnouncement] = useState<string>('');
    const hold = useHeldPlace(steps);
    const keyOf = (step: EditStep) => stepsKey([step], String);
    const storedKeys = stored.map(keyOf);

    const move = (key: number, index: number, by: -1 | 1) => {
        hold(moveId(stepRowId(key), by));
        update(state => moveStep(state, key, by));
        setAnnouncement(`Step ${index + 1} is now step ${index + by + 1} of ${steps.length}.`);
    };

    const split = (key: number, index: number, place: number): boolean => {
        const possible = splitStep(steps, lines, key, place).length > steps.length;
        if (possible) {
            update(state => splitStep(state, lines, key, place));
            setAnnouncement(`The rest is now step ${index + 2} of ${steps.length + 1}.`);
        }
        return possible;
    };

    return (
        <section aria-labelledby={HEADING_ID} className="mt-6">
            <h4 id={HEADING_ID} className="mb-2 text-lg font-medium text-indigo-400">Instructions</h4>
            <p role="status" className="sr-only">{announcement}</p>
            {isNews && (
                <div role="group" aria-label="Stored steps" className="mb-3 rounded-lg border border-yellow-400 p-3 wrap-anywhere">
                    <p className="text-yellow-400">
                        {`The steps were changed since you opened this recipe. ${stored.length > 0 ? 'Stored now:' : 'None are stored now.'}`}
                    </p>
                    <ol className="my-2 list-decimal pl-6">
                        {stored.map(step => <li key={step.key} className="whitespace-pre-wrap">{stepText(step, lines)}</li>)}
                    </ol>
                    <p className="mb-2 text-yellow-400">Saving replaces them with the steps below.</p>
                    <button type="button" className={secondaryButtonClasses} onClick={onTakeStored}>Use the stored steps</button>
                </div>
            )}
            {steps.length === 0 && <p className="mb-2 text-gray-400">No steps yet.</p>}
            <ol aria-labelledby={HEADING_ID} className="mb-3 flex flex-col gap-2">
                {steps.map((step, index) => (
                    <StepRow
                        key={step.key}
                        step={step}
                        lines={lines}
                        index={index}
                        count={steps.length}
                        open={step.key === openKey}
                        isChanged={!storedKeys.includes(keyOf(step))}
                        showError={showErrors}
                        onOpen={open => onOpen(open ? step.key : null)}
                        onEdit={change => update(state => editStep(state, step.key, change))}
                        onEditMention={(mention, patch) => update(state => editMention(state, step.key, mention, patch))}
                        onSplit={place => split(step.key, index, place)}
                        onMove={by => move(step.key, index, by)}
                        onRemove={() => onRemove(step.key)}
                    />
                ))}
            </ol>
            <button
                type="button"
                id={ADD_STEP_ID}
                className={secondaryButtonClasses}
                // The new step opens with its text focused.
                onClick={() => { onOpen(nextStepKey(steps)); update(addStep); }}
            >
                <Plus size={20} aria-hidden="true" />
                Add step
            </button>
        </section>
    );
};

export default InstructionSteps;
