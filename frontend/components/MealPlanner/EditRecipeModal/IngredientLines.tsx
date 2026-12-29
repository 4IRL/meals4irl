import { Plus } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { secondaryButtonClasses } from '@/components/shared/buttonStyles';
import { addLine, editedLineName, editLine, LineEdit, moveLine, stepsUsing } from '@/lib/recipeLineEdit';
import type { Ingredient, RecipeInstruction } from '@/types/MealPlanTypes';

import IngredientLineRow from './IngredientLineRow';
import { ADD_LINE_ID, moveId } from './lineIds';

const HEADING_ID = 'recipe-lines-heading';

type IngredientLinesProps = {
    edit: LineEdit;
    steps: RecipeInstruction[];
    catalog: Ingredient[];
    openKey: number | null;
    showErrors: boolean;
    update: (change: (edit: LineEdit) => LineEdit) => void;
    onOpen: (key: number | null) => void;
    onRemove: (key: number) => void;
};

// The recipe's ingredient lines, in order; one at a time is open for editing.
const IngredientLines = ({ edit, steps, catalog, openKey, showErrors, update, onOpen, onRemove }: IngredientLinesProps) => {
    const [announcement, setAnnouncement] = useState<string>('');
    const movedRef = useRef<{ id: string; top: number } | null>(null);
    const listRef = useRef<HTMLUListElement>(null);

    // Moving a row in the page drops its focus and slides it from under the thumb. Give both back, so
    // a line can be moved several places by tapping one spot.
    useLayoutEffect(() => {
        const moved = movedRef.current;
        const button = moved && document.getElementById(moved.id);
        movedRef.current = null;
        if (!moved || !button) return;
        button.focus({ preventScroll: true });
        const scroller = listRef.current?.closest('[data-scroller]');
        if (scroller) scroller.scrollTop += button.getBoundingClientRect().top - moved.top;
    }, [edit.lines]);

    const move = (key: number, index: number, by: -1 | 1) => {
        const id = moveId(key, by);
        const button = document.getElementById(id);
        if (button) movedRef.current = { id, top: button.getBoundingClientRect().top };
        update(state => moveLine(state, key, by));
        setAnnouncement(`${editedLineName(edit.lines[index])} is now ${index + by + 1} of ${edit.lines.length}.`);
    };

    return (
        <section aria-labelledby={HEADING_ID}>
            <h4 id={HEADING_ID} className="mb-2 text-lg font-medium text-indigo-400">Ingredients</h4>
            <p role="status" className="sr-only">{announcement}</p>
            {edit.lines.length === 0 && <p className="mb-2 text-gray-400">No ingredients yet.</p>}
            <ul ref={listRef} aria-labelledby={HEADING_ID} className="mb-3 flex flex-col gap-2">
                {edit.lines.map((line, index) => (
                    <IngredientLineRow
                        key={line.key}
                        line={line}
                        index={index}
                        count={edit.lines.length}
                        open={line.key === openKey}
                        showError={showErrors}
                        uses={line.stored ? stepsUsing(steps, edit.base, line.stored.id) : []}
                        catalog={catalog}
                        onOpen={open => onOpen(open ? line.key : null)}
                        onEdit={patch => update(state => editLine(state, line.key, patch))}
                        onMove={by => move(line.key, index, by)}
                        onRemove={() => onRemove(line.key)}
                    />
                ))}
            </ul>
            <button
                type="button"
                id={ADD_LINE_ID}
                className={secondaryButtonClasses}
                // The new line opens with its picker focused.
                onClick={() => { onOpen(edit.nextKey); update(addLine); }}
            >
                <Plus size={20} aria-hidden="true" />
                Add ingredient
            </button>
        </section>
    );
};

export default IngredientLines;
