import { ChevronDown, ChevronUp } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import { formatRecipeAmount } from '@/lib/format';
import type { RecipeIngredient } from '@/types/MealPlanTypes';

import { withSubstitute } from './recipeSwap';
import { storedAmount } from './useRecipeUnits';

interface SubstituteChoicesProps {
    // The line as stored, and as it is used now.
    line: RecipeIngredient;
    used: RecipeIngredient;
    // Null goes back to the recipe's own ingredient.
    onUse: (substituteId: number | null) => void;
    children: ReactNode;
}

const textOf = (line: RecipeIngredient): string => {
    const amount = storedAmount(line);
    const name = [line.ingredient.name, ...(line.ingredient.qualifiers ?? [])].join(', ');
    return amount ? `${formatRecipeAmount(amount.qty, amount.unit)} ${name}` : name;
};

// A line that has substitutes: they show on request, and one of them can be used instead.
const SubstituteChoices = ({ line, used, onUse, children }: SubstituteChoicesProps) => {
    const listId = useId();
    const [open, setOpen] = useState<boolean>(false);
    const Chevron = open ? ChevronUp : ChevronDown;
    const isOwnUsed = used.ingredient_id === line.ingredient_id;
    const choices = [
        { id: null, line, used: isOwnUsed },
        ...(line.substitutes ?? []).map(substitute => ({
            id: substitute.ingredient.id,
            line: withSubstitute(line, substitute),
            used: !isOwnUsed && used.ingredient_id === substitute.ingredient.id
        }))
    ];
    return (
        <>
            <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-4">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                    {children}
                    {!isOwnUsed && <p className="text-sm text-gray-400">{`in place of ${textOf(line)}`}</p>}
                </div>
                <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={open ? listId : undefined}
                    aria-label={`Substitutes for ${line.ingredient.name}`}
                    className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-lg bg-transparent px-2 text-sm text-indigo-300 hover:bg-gray-700"
                    onClick={() => setOpen(!open)}
                >
                    Substitutes
                    <Chevron size={16} aria-hidden="true" />
                </button>
            </div>
            {open && (
                <div id={listId} role="group" aria-label={`Use for ${line.ingredient.name}`} className="mb-2 flex flex-col gap-2 sm:max-w-md">
                    {choices.map(choice => (
                        <button
                            key={choice.id ?? 'own'}
                            type="button"
                            aria-pressed={choice.used}
                            className={`min-h-12 rounded-lg border px-3 py-2 text-left [overflow-wrap:anywhere] hover:bg-gray-700 ${choice.used ? 'border-indigo-400 bg-gray-700 text-white' : 'border-gray-600 bg-transparent'}`}
                            onClick={() => onUse(choice.id)}
                        >
                            {textOf(choice.line)}
                            {choice.id === null && <span className="block text-sm text-gray-400">As in the recipe</span>}
                        </button>
                    ))}
                </div>
            )}
        </>
    );
};

export default SubstituteChoices;
