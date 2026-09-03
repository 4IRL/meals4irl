import { useState } from 'react';

import { IngredientConversionResult, RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import { APIError } from '../../../apiServiceClasses/baseAPI.ts';
import { ingredientsAPI } from '../../../apiServiceClasses/ingredientsAPI.ts';
import { massUnits, massUnitsWithoutX, volumeUnits } from '../../../assets/constants.ts';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
type UnitOption = MassUnit | VolumeUnit;
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

// The two convertible families the backend can bridge between. 'x' is a
// display-only pseudo-unit (count-style RecipeIngredientLink units) that the
// backend conversion vocabulary rejects, so it belongs to neither.
const unitFamilies: readonly (readonly UnitOption[])[] = [massUnitsWithoutX, volumeUnits];

// Returns the family containing `unit`, or undefined when it is in none.
function familyFor(unit: string): readonly UnitOption[] | undefined {
    return unitFamilies.find((family) => family.some((member) => member === unit));
}

interface IngredientUnitConverterProps {
    recipeIngredient: RecipeIngredient;
    qtyOverride?: number;
    unitOverride?: string;
}

function IngredientUnitConverter({ recipeIngredient, qtyOverride, unitOverride }: IngredientUnitConverterProps) {
    // Derived from unitFamilies so the flat target list and the per-family
    // lookup cannot drift; the display-only 'x' is never offered as a target
    // (see unitFamilies above).
    const allConvertibleUnits: UnitOption[] = unitFamilies.flat();
    const [selectedQty, setSelectedQty] = useState<number>(qtyOverride ?? recipeIngredient.qty ?? 0);
    const [selectedUnit, setSelectedUnit] = useState<UnitOption>(
        (unitOverride as UnitOption) ?? (recipeIngredient.unit as UnitOption) ?? allConvertibleUnits[0]
    );
    const [showUnitDropdown, setShowUnitDropdown] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    const density = recipeIngredient.ingredient.density;

    // Offer only targets the backend can actually convert to: same-family
    // conversions need no density, so the current unit's own family is always
    // available; cross-family (mass<->volume) bridging requires the
    // ingredient's density, so the other family joins only when one exists.
    // A unit in no family (see unitFamilies above) stays display-only, even
    // with a density.
    const sameFamilyUnits: readonly UnitOption[] = familyFor(selectedUnit) ?? [];
    const availableUnits: UnitOption[] =
        density && sameFamilyUnits.length > 0 ? allConvertibleUnits : [...sameFamilyUnits];

    const handleUnitClick = (): void => {
        if (availableUnits.length > 0) {
            setShowUnitDropdown(true);
        }
    };

    const handleUnitChange = async (newUnit: UnitOption): Promise<void> => {
        // Enforce the single-request invariant here rather than relying on the disabled select alone.
        if (loading) return;
        setError(null);
        setLoading(true);
        // Declared outside the try so it stays in scope after the catch guard.
        let result: IngredientConversionResult;
        try {
            result = await ingredientsAPI.convertIngredientUnit(
                recipeIngredient.ingredient.id,
                selectedQty,
                selectedUnit,
                newUnit
            );
        } catch (err) {
            if (err instanceof APIError) {
                // Server rejected the conversion (missing density, unrecognized
                // unit, ...): surface the message inline and keep the previous
                // qty/unit — no silent coercion to 0 like the old client-side
                // standardDensity=0 fallback.
                setError(err.message);
                return;
            }
            // Anything else is an unrelated bug, not a conversion failure —
            // re-throw so it surfaces via the console/nearest error boundary
            // instead of being mislabeled as a conversion error.
            throw err;
        } finally {
            setLoading(false);
        }
        setSelectedQty(result.convertedQty);
        setSelectedUnit(newUnit);
        setShowUnitDropdown(false);
    };

    if (showUnitDropdown) {
        return (
            <div>
                <span className='ingredientQty'>{selectedQty}</span>
                <span className='ingredientUnit'>
                    <select
                        className="ml-2 bg-gray-700 text-white rounded-md p-1"
                        value={selectedUnit}
                        aria-label={`Unit for ${recipeIngredient.ingredient.name}`}
                        disabled={loading}
                        onChange={(event) => handleUnitChange(event.target.value as UnitOption)}
                        onBlur={() => setShowUnitDropdown(false)}
                        autoFocus
                    >
                        {availableUnits.map((unit: UnitOption, index: number) => (
                            <option
                                key={index}
                                value={unit}
                            >
                                {unit}
                            </option>
                        ))}
                    </select>
                </span>
                {error && <p className="text-red-500 text-sm">{error}</p>}
            </div>
        )
    } else {

        return (
            <div
                className="mr-2"
                data-testid={`ingredient-unit-${recipeIngredient.id}`}
                onClick={() => handleUnitClick()}
            >
                {selectedQty}{selectedUnit == 'x' ? '' : ' '}{selectedUnit}
                {error && <p className="text-red-500 text-sm">{error}</p>}
            </div>
        )
    }

}

export default IngredientUnitConverter;
