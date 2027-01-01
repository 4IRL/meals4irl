import { useId, useRef, useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';

import { primaryButtonClasses, secondaryButtonClasses } from '@/components/shared/buttonStyles';
import { comboboxInputSx, comboboxPaperSx, inputClasses, labelClasses } from '@/components/shared/formStyles';
import { ingredientOptionLabel, parseQualifiers } from '@/lib/ingredients';
import { catalogMatches, ReviewIngredient, toReviewIngredient } from '@/lib/recipeDraft';
import type { Ingredient } from '@/types/MealPlanTypes';

type IngredientPickerProps = {
    catalog: Ingredient[];
    // Prefills a new ingredient; without it, the text typed into the search does.
    suggested?: { name: string; qualifiers: string[] };
    autoFocus?: boolean;
    label?: string;
    // False: only what the catalog has.
    canCreate?: boolean;
    onPick: (ingredient: ReviewIngredient) => void;
};

// Picks a recipe line's ingredient from the catalog, or plans a new one (created only when the
// recipe is saved). Shared by the import review and the saved recipe's editor.
const IngredientPicker = ({ catalog, suggested, autoFocus = false, label = 'Pick an ingredient', canCreate = true, onPick }: IngredientPickerProps) => {
    const fieldId = useId();
    const [typed, setTyped] = useState<string>('');
    const [creating, setCreating] = useState<boolean>(false);
    const [name, setName] = useState<string>('');
    const [qualifiers, setQualifiers] = useState<string>('');
    const [nameError, setNameError] = useState<boolean>(false);
    const nameRef = useRef<HTMLInputElement>(null);

    const sortedCatalog = [...catalog].sort((first, second) =>
        ingredientOptionLabel(first).localeCompare(ingredientOptionLabel(second)));

    const startCreating = () => {
        if (creating) {
            setName(typed);
            nameRef.current?.focus();
            return;
        }
        setName(suggested?.name ?? typed);
        setQualifiers(suggested?.qualifiers.join(', ') ?? '');
        setNameError(false);
        setCreating(true);
    };

    const planNewIngredient = () => {
        if (!name.trim()) {
            setNameError(true);
            return;
        }
        const planned = { id: null, name: name.trim(), qualifiers: parseQualifiers(qualifiers) ?? [] };
        // Already in the catalog under that name: link it rather than add a duplicate.
        const [existing] = catalogMatches(catalog, planned.name, planned.qualifiers);
        onPick(existing ? toReviewIngredient(existing) : planned);
    };

    return (
        <>
            <div>
                <label htmlFor={`${fieldId}-pick`} className={labelClasses}>{label}</label>
                <Autocomplete
                    id={`${fieldId}-pick`}
                    options={sortedCatalog}
                    value={null}
                    onChange={(_event, picked) => {
                        if (picked) onPick(toReviewIngredient(picked));
                    }}
                    onInputChange={(_event, value, reason) => { if (reason === 'input') setTyped(value); }}
                    getOptionLabel={ingredientOptionLabel}
                    getOptionKey={ingredient => ingredient.id}
                    // The list covers the button below, so its message is a button too.
                    noOptionsText={!canCreate ? <p className="px-4 py-3">No other ingredient by that name.</p> : (
                        <button type="button" className="min-h-12 w-full bg-transparent px-4 py-2 text-left hover:bg-gray-700" onClick={startCreating}>
                            No such ingredient. <span className="text-indigo-300 underline">Create it</span>
                        </button>
                    )}
                    slotProps={{ paper: { sx: { ...comboboxPaperSx, '& .MuiAutocomplete-noOptions': { color: '#d1d5db', padding: 0 } } } }}
                    renderInput={params => <TextField {...params} placeholder="Type to search" autoFocus={autoFocus} sx={comboboxInputSx} />}
                />
            </div>
            {!canCreate ? null : creating ? (
                <div className="flex flex-col gap-3">
                    <div>
                        <label htmlFor={`${fieldId}-name`} className={labelClasses}>New ingredient name</label>
                        <input
                            ref={nameRef}
                            id={`${fieldId}-name`}
                            type="text"
                            className={`${inputClasses} min-h-12`}
                            autoFocus
                            value={name}
                            aria-invalid={nameError}
                            aria-describedby={nameError ? `${fieldId}-name-error` : undefined}
                            onChange={event => { setName(event.target.value); setNameError(false); }}
                        />
                        {nameError && (
                            <p id={`${fieldId}-name-error`} role="alert" className="mt-1 text-sm text-red-400">
                                Enter a name.
                            </p>
                        )}
                    </div>
                    <div>
                        <label htmlFor={`${fieldId}-qualifiers`} className={labelClasses}>
                            Qualifiers, separated by commas (optional)
                        </label>
                        <input
                            id={`${fieldId}-qualifiers`}
                            type="text"
                            className={`${inputClasses} min-h-12`}
                            value={qualifiers}
                            onChange={event => setQualifiers(event.target.value)}
                        />
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className={primaryButtonClasses} onClick={planNewIngredient}>
                            Use new ingredient
                        </button>
                        <button type="button" className={secondaryButtonClasses} onClick={() => setCreating(false)}>
                            Cancel
                        </button>
                    </div>
                </div>
            ) : (
                <button type="button" className={`${secondaryButtonClasses} self-start`} onClick={startCreating}>
                    Create new ingredient
                </button>
            )}
        </>
    );
};

export default IngredientPicker;
