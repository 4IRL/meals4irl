import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { useId, useState } from 'react';

import AmountFields from '@/components/MealPlanner/RecipeLine/AmountFields';
import IngredientPicker from '@/components/MealPlanner/RecipeLine/IngredientPicker';
import { secondaryButtonClasses } from '@/components/shared/buttonStyles';
import { EditLine, editedLineName, EditSubstitute, lineUnits, substituteAmount, substituteError, substituteName } from '@/lib/recipeLineEdit';
import type { Ingredient } from '@/types/MealPlanTypes';

type SubstituteFieldsProps = {
    line: EditLine;
    catalog: Ingredient[];
    onChange: (substitutes: EditSubstitute[]) => void;
    // Enter in an amount, which does the same as in the line's own.
    onEnter: () => void;
};

// What can stand in for the line's ingredient, each with its own amount; hidden until asked for.
// They are saved with the line.
const SubstituteFields = ({ line, catalog, onChange, onEnter }: SubstituteFieldsProps) => {
    const fieldId = useId();
    const [shown, setShown] = useState<boolean>(false);
    const [adding, setAdding] = useState<boolean>(false);
    const { substitutes } = line;
    // Something wrong in here is never hidden.
    const open = shown || substitutes.some(substitute => substituteError(line, substitute));
    const taken = [line.ingredient?.id, ...substitutes.map(({ ingredient }) => ingredient.id)];
    const focusLater = (id: string) => setTimeout(() => document.getElementById(id)?.focus());

    const add = (ingredient: Ingredient) => {
        onChange([...substitutes, { ingredient, qty: '', unit: '' }]);
        setAdding(false);
        focusLater(`${fieldId}-${ingredient.id}-qty`);
    };
    const edit = (id: number, patch: Partial<EditSubstitute>) =>
        onChange(substitutes.map(substitute => (substitute.ingredient.id === id ? { ...substitute, ...patch } : substitute)));
    const remove = (id: number) => {
        onChange(substitutes.filter(({ ingredient }) => ingredient.id !== id));
        focusLater(`${fieldId}-add`);
    };

    const Chevron = open ? ChevronUp : ChevronDown;
    return (
        // Whoever works in here keeps it open, also when what was wrong is put right.
        <div onFocus={event => { if (event.target.id !== `${fieldId}-toggle`) setShown(true); }}>
            <button
                type="button"
                id={`${fieldId}-toggle`}
                aria-expanded={open}
                aria-controls={open ? `${fieldId}-substitutes` : undefined}
                className={secondaryButtonClasses}
                onClick={() => { setShown(!open); setAdding(false); }}
            >
                {`Substitutes${substitutes.length > 0 ? ` (${substitutes.length})` : ''}`}
                <Chevron size={20} aria-hidden="true" />
            </button>
            {open && (
                <div
                    id={`${fieldId}-substitutes`}
                    role="group"
                    aria-label={`Substitutes for ${editedLineName(line)}`}
                    className="mt-3 flex flex-col gap-4 border-l-2 border-gray-600 pl-3"
                    onKeyDown={event => {
                        if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
                        // It must not submit the recipe form; in the picker it picks an option.
                        event.preventDefault();
                        if (event.target.role !== 'combobox') onEnter();
                    }}
                >
                    {substitutes.length === 0 && !adding && <p className="text-gray-400">No substitutes yet.</p>}
                    {substitutes.map(substitute => {
                        const { id } = substitute.ingredient;
                        const name = substituteName(substitute);
                        return (
                            <div key={id} role="group" aria-label={`Substitute ${name}`} className="flex flex-col gap-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="flex-1 min-w-32 font-medium">{name}</p>
                                    <button
                                        type="button"
                                        aria-label={`Remove the substitute ${name}`}
                                        className={secondaryButtonClasses}
                                        onClick={() => remove(id)}
                                    >
                                        Remove
                                    </button>
                                </div>
                                <AmountFields
                                    qty={substitute.qty}
                                    unit={substitute.unit}
                                    units={lineUnits(substituteAmount(line, substitute))}
                                    error={substituteError(line, substitute)}
                                    qtyId={`${fieldId}-${id}-qty`}
                                    onQtyChange={qty => edit(id, { qty })}
                                    onUnitChange={unit => edit(id, { unit })}
                                />
                            </div>
                        );
                    })}
                    {adding ? (
                        <IngredientPicker
                            catalog={catalog.filter(({ id }) => !taken.includes(id))}
                            label="Pick a substitute"
                            canCreate={false}
                            autoFocus
                            onPick={picked => {
                                const ingredient = catalog.find(({ id }) => id === picked.id);
                                if (ingredient) add(ingredient);
                            }}
                        />
                    ) : (
                        <button type="button" id={`${fieldId}-add`} className={`${secondaryButtonClasses} self-start`} onClick={() => setAdding(true)}>
                            <Plus size={20} aria-hidden="true" />
                            Add substitute
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default SubstituteFields;
