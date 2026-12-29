import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';

import { ingredientVolumeUnitOptions, massUnitsWithoutX } from '@/assets/constants';
import { comboboxInputSx, comboboxPaperSx, inputClasses, labelClasses } from '@/components/shared/formStyles';
import { unitLabel } from '@/lib/format';
import { IngredientValuesForm } from '@/lib/ingredients';
import {
    DENSITY_UNPARSEABLE_HINT,
    ingredientOptionLabel,
    IngredientLinkFieldsProps,
    NEW_INGREDIENT,
    NO_INGREDIENT
} from '@/hooks/useIngredientLink';

// The ingredient-link card shared by the product forms: the ingredient picker,
// then the picked ingredient's density/unit fields, the new-ingredient fields,
// or (for "No ingredient") one line saying none is linked. State and
// validation live in useIngredientLink.

const unitSelectClasses = 'w-24 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white';

// Density + mass unit + per-unit (a volume unit or ea, the density's
// denominator) inputs, shared by the new-ingredient fields and the
// existing-ingredient edit fields (only one set renders at a time).
// A number input reports unparseable text (e.g. "1e") as value '' with
// validity.badInput set, so `densityUnparseable` flags it instead of the
// value silently reading as blank. It is read in onInput, not onChange:
// React skips onChange while the value stays '' (e.g. typing "e" into an
// empty field), but fires onInput for every native input event.
const IngredientValueFields = ({
    values,
    onChange,
    densityUnparseable,
    onDensityUnparseableChange
}: {
    values: IngredientValuesForm;
    onChange: (values: IngredientValuesForm) => void;
    densityUnparseable: boolean;
    onDensityUnparseableChange: (unparseable: boolean) => void;
}) => (
    <div className="flex flex-wrap gap-4">
        <div>
            <label htmlFor="ingredient-density" className={labelClasses}>
                Density
            </label>
            <input
                id="ingredient-density"
                type="number"
                min="0"
                step="0.001"
                className="w-28 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                placeholder="optional"
                value={values.density}
                aria-invalid={densityUnparseable}
                aria-describedby={densityUnparseable ? 'ingredient-density-error' : undefined}
                onInput={event => onDensityUnparseableChange(event.currentTarget.validity.badInput)}
                onChange={event => onChange({ ...values, density: event.target.value })}
            />
            {densityUnparseable && (
                <p id="ingredient-density-error" className="text-red-500 text-xs mt-1">
                    {DENSITY_UNPARSEABLE_HINT}
                </p>
            )}
        </div>
        <div>
            <label htmlFor="ingredient-mass-unit" className={labelClasses}>
                Mass Unit
            </label>
            <select
                id="ingredient-mass-unit"
                className={unitSelectClasses}
                value={values.massUnit ?? ''}
                // The DOM types the value as string, but the select only offers massUnitsWithoutX.
                onChange={event => onChange({ ...values, massUnit: (event.target.value || undefined) as IngredientValuesForm['massUnit'] })}
            >
                <option value="">—</option>
                {massUnitsWithoutX.map(unit => (
                    <option key={unit} value={unit}>
                        {unit}
                    </option>
                ))}
            </select>
        </div>
        <div>
            <label htmlFor="ingredient-volume-unit" className={labelClasses}>
                Per Unit
            </label>
            <select
                id="ingredient-volume-unit"
                className={unitSelectClasses}
                value={values.volumeUnit ?? ''}
                // The DOM types the value as string, but the select only offers ingredientVolumeUnitOptions.
                onChange={event => onChange({ ...values, volumeUnit: (event.target.value || undefined) as IngredientValuesForm['volumeUnit'] })}
            >
                <option value="">—</option>
                {ingredientVolumeUnitOptions.map(unit => (
                    <option key={unit} value={unit}>
                        {unitLabel(unit)}
                    </option>
                ))}
            </select>
        </div>
    </div>
);

const IngredientLinkFields = ({
    ingredientChoice,
    ingredientOptions,
    choiceLabel,
    filterIngredientOptions,
    selectIngredient,
    selectedIngredient,
    existingEdits,
    setExistingEdits,
    newIngredient,
    setNewIngredient,
    updateNewIngredient,
    matchingIngredient,
    editMatchingIngredient,
    densityUnparseable,
    setDensityUnparseable,
    heading = 'Ingredient Link',
    description = 'Pick an existing ingredient, create a new one, or choose "No ingredient" for non-food items.'
}: IngredientLinkFieldsProps & { heading?: string; description?: string }) => (
    <div className="bg-gray-800 rounded-lg p-4 mb-4 border border-gray-700">
        {/* Ingredient link (optional) */}
        <h3 className="font-bold mb-1">{heading}</h3>
        <p className="text-sm text-gray-400 mb-3">{description}</p>
        <div className="mb-4">
            <label htmlFor="ingredient-choice" className={labelClasses}>
                Ingredient
            </label>
            <Autocomplete
                id="ingredient-choice"
                size="small"
                disableClearable
                options={ingredientOptions}
                value={ingredientChoice}
                onChange={(_event, choice) => selectIngredient(choice)}
                getOptionLabel={choiceLabel}
                // Key by id: two ingredients can share a label.
                getOptionKey={choice => choice}
                filterOptions={filterIngredientOptions}
                slotProps={{ paper: { sx: comboboxPaperSx } }}
                renderInput={params => (
                    <TextField {...params} placeholder="Type to search" sx={comboboxInputSx} />
                )}
            />
        </div>
        {ingredientChoice === NO_INGREDIENT ? (
            <p className="text-sm text-gray-400">This product is saved without an ingredient.</p>
        ) : selectedIngredient ? (
            <>
                <p className="text-sm text-gray-400 mb-3">
                    Changes to these values update this ingredient everywhere it is used.
                </p>
                <IngredientValueFields
                    key={ingredientChoice}
                    values={existingEdits}
                    onChange={setExistingEdits}
                    densityUnparseable={densityUnparseable}
                    onDensityUnparseableChange={setDensityUnparseable}
                />
            </>
        ) : (
            <>
                <div className="flex flex-wrap gap-4 mb-4">
                    <div className="flex-1 min-w-40">
                        <label htmlFor="ingredient-name" className={labelClasses}>
                            Ingredient Name
                        </label>
                        <input
                            id="ingredient-name"
                            type="text"
                            className={inputClasses}
                            placeholder="e.g. sauce"
                            value={newIngredient.name}
                            onChange={event => updateNewIngredient('name', event.target.value)}
                        />
                    </div>
                    <div className="flex-1 min-w-40">
                        <label htmlFor="ingredient-qualifiers" className={labelClasses}>
                            Ingredient Qualifiers
                        </label>
                        <input
                            id="ingredient-qualifiers"
                            type="text"
                            className={inputClasses}
                            placeholder="comma-separated, e.g. pasta, tomato"
                            value={newIngredient.qualifiers}
                            onChange={event => updateNewIngredient('qualifiers', event.target.value)}
                        />
                    </div>
                </div>
                {matchingIngredient && (
                    <div
                        role="alert"
                        className="mb-4 p-3 rounded-lg border border-yellow-600 bg-yellow-900/40 text-sm text-yellow-200"
                    >
                        <p className="mb-2">
                            “{ingredientOptionLabel(matchingIngredient)}” already exists. Saving
                            will link to it and ignore the density and units entered here.
                        </p>
                        <button
                            type="button"
                            className="min-h-12 bg-yellow-700 text-white px-3 py-1 rounded-lg hover:bg-yellow-600 transition-colors"
                            onClick={() => editMatchingIngredient(matchingIngredient)}
                        >
                            Edit existing ingredient
                        </button>
                    </div>
                )}
                <IngredientValueFields
                    key={NEW_INGREDIENT}
                    values={newIngredient}
                    onChange={values => setNewIngredient(previous => ({ ...previous, ...values }))}
                    densityUnparseable={densityUnparseable}
                    onDensityUnparseableChange={setDensityUnparseable}
                />
            </>
        )}
    </div>
);

export default IngredientLinkFields;
