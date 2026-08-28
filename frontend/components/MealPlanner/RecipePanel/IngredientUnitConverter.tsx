import { useState } from 'react';

import { IngredientConversionResult, RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import { APIError } from '../../../apiServiceClasses/baseAPI.ts';
import { ingredientsAPI } from '../../../apiServiceClasses/ingredientsAPI.ts';
import { massUnits, volumeUnits } from '../../../assets/constants.ts';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
type UnitOption = MassUnit | VolumeUnit;
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

interface IngredientUnitConverterProps {
    recipeIngredient: RecipeIngredient;
    qtyOverride?: number;
    unitOverride?: string;
}

function IngredientUnitConverter({ recipeIngredient, qtyOverride, unitOverride }: IngredientUnitConverterProps) {
    // 'x' is a display-only pseudo-unit (count-style RecipeIngredientLink units);
    // the backend conversion vocabulary rejects it, so never offer it as a target.
    const availableUnits = [
        ...massUnits.filter((unit): unit is Exclude<MassUnit, 'x'> => unit !== 'x'),
        ...volumeUnits
    ];
    const [selectedQty, setSelectedQty] = useState<number>(qtyOverride ?? recipeIngredient.qty ?? 0);
    const [selectedUnit, setSelectedUnit] = useState<UnitOption>(
        (unitOverride as UnitOption) ?? (recipeIngredient.unit as UnitOption) ?? availableUnits[0]
    );
    const [showUnitDropdown, setShowUnitDropdown] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    const density = recipeIngredient.ingredient.density;

    const handleUnitClick = (): void => {
        if (density) {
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
        setSelectedQty(result.converted_qty);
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
                        onChange={(e) => handleUnitChange(e.target.value as UnitOption)}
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
