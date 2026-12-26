import { useId, useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';

import { comboboxInputSx, comboboxPaperSx, inputClasses, labelClasses } from '@/components/shared/formStyles';
import { ingredientOptionLabel, parseQualifiers } from '@/lib/ingredients';
import { catalogMatches, dropQualifier, editLine, ReviewLine, toReviewIngredient } from '@/lib/recipeDraft';
import type { Ingredient } from '@/types/MealPlanTypes';

import { primaryButtonClasses, secondaryButtonClasses } from './reviewStyles';
import type { UpdateReview } from './_ImportRecipe';

type IngredientMatcherProps = {
    line: ReviewLine;
    catalog: Ingredient[];
    update: UpdateReview;
};

// Matches an unmatched line to the catalog: trim its qualifiers, pick an existing ingredient, or
// plan a new one (created only when the recipe is saved).
const IngredientMatcher = ({ line, catalog, update }: IngredientMatcherProps) => {
    const fieldId = useId();
    const [creating, setCreating] = useState<boolean>(false);
    const [name, setName] = useState<string>('');
    const [qualifiers, setQualifiers] = useState<string>('');
    const [nameError, setNameError] = useState<boolean>(false);

    const sortedCatalog = [...catalog].sort((first, second) =>
        ingredientOptionLabel(first).localeCompare(ingredientOptionLabel(second)));

    const startCreating = () => {
        setName(line.draft.name);
        setQualifiers(line.qualifiers.join(', '));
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
        update(state => editLine(state, line.key, { ingredient: existing ? toReviewIngredient(existing) : planned }));
    };

    return (
        <div className="flex flex-col gap-3">
            {line.qualifiers.length > 0 && (
                <div>
                    <p className="text-sm text-gray-300 mb-1">
                        Take out brands and sizes that are not part of the ingredient:
                    </p>
                    <ul className="flex flex-col gap-2">
                        {line.qualifiers.map((qualifier, index) => (
                            <li key={`${index}-${qualifier}`} className="flex flex-wrap items-center gap-2">
                                <span className="font-medium min-w-0">{qualifier}</span>
                                <button
                                    type="button"
                                    aria-label={`Move ${qualifier} to the prep note`}
                                    className={secondaryButtonClasses}
                                    onClick={() => update(state => dropQualifier(state, line.key, index, true, catalog))}
                                >
                                    To prep note
                                </button>
                                <button
                                    type="button"
                                    aria-label={`Remove ${qualifier}`}
                                    className={secondaryButtonClasses}
                                    onClick={() => update(state => dropQualifier(state, line.key, index, false, catalog))}
                                >
                                    Remove
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            <div>
                <label htmlFor={`${fieldId}-pick`} className={labelClasses}>Pick an ingredient</label>
                <Autocomplete
                    id={`${fieldId}-pick`}
                    options={sortedCatalog}
                    value={null}
                    onChange={(_event, picked) => {
                        if (picked) update(state => editLine(state, line.key, { ingredient: toReviewIngredient(picked) }));
                    }}
                    getOptionLabel={ingredientOptionLabel}
                    getOptionKey={ingredient => ingredient.id}
                    noOptionsText="No such ingredient. Create it below."
                    slotProps={{ paper: { sx: { ...comboboxPaperSx, '& .MuiAutocomplete-noOptions': { color: '#d1d5db' } } } }}
                    renderInput={params => <TextField {...params} placeholder="Type to search" sx={comboboxInputSx} />}
                />
            </div>
            {creating ? (
                <div className="flex flex-col gap-3">
                    <div>
                        <label htmlFor={`${fieldId}-name`} className={labelClasses}>New ingredient name</label>
                        <input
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
        </div>
    );
};

export default IngredientMatcher;
