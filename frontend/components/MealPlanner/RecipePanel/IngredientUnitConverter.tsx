import { useState } from 'react';

import type { RecipeIngredient, RefSegment } from '@/types/MealPlanTypes';
import { APIError } from '@/api/baseAPI';
import { formatRecipeAmount, formatRecipeQty, unitLabel } from '@/lib/format';
import { convertibleUnits, storedAmount, type RecipeUnits, type UnitOption } from './useRecipeUnits';

interface IngredientUnitConverterProps {
    recipeIngredient: RecipeIngredient;
    // The step's reference to the ingredient, which may use its own amount.
    segment?: RefSegment;
    units: RecipeUnits;
}

// An amount that opens a unit list when clicked. Inline, so it reads as part of the line's text.
function IngredientUnitConverter({ recipeIngredient, segment, units }: IngredientUnitConverterProps) {
    const [showUnitDropdown, setShowUnitDropdown] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    const { ingredient } = recipeIngredient;
    const stored = storedAmount(recipeIngredient, segment);
    if (!stored) return null;
    const { qty, unit: shownUnit } = units.shownAmount(ingredient, stored);
    const availableUnits = convertibleUnits(ingredient, shownUnit);

    // A list holding just the current unit offers no conversion.
    const handleUnitClick = (): void => {
        if (availableUnits.length >= 2) {
            setShowUnitDropdown(true);
        }
    };

    const handleUnitChange = async (newUnit: UnitOption): Promise<void> => {
        // Enforce the single-request invariant here rather than relying on the disabled select alone.
        if (units.isConverting(ingredient)) return;
        setError(null);
        try {
            await units.showIn(ingredient, newUnit);
        } catch (err) {
            if (err instanceof APIError) {
                // Server rejected the conversion (missing density, unrecognized
                // unit, ...): surface the message inline and keep the previous
                // qty/unit.
                setError(err.message);
                return;
            }
            // Anything else is an unrelated bug, not a conversion failure —
            // re-throw so it surfaces via the console/nearest error boundary
            // instead of being mislabeled as a conversion error.
            throw err;
        }
        setShowUnitDropdown(false);
    };

    const errorMessage = error && <span className="block text-red-500 text-sm">{error}</span>;

    if (showUnitDropdown) {
        return (
            <span>
                <span className='ingredientQty'>{formatRecipeQty(qty)}</span>
                <span className='ingredientUnit'>
                    <select
                        className="ml-2 bg-gray-700 text-white rounded-md p-1"
                        value={shownUnit}
                        aria-label={`Unit for ${ingredient.name}`}
                        disabled={units.isConverting(ingredient)}
                        onChange={(event) => handleUnitChange(event.target.value as UnitOption)}
                        onBlur={() => setShowUnitDropdown(false)}
                        autoFocus
                    >
                        {availableUnits.map((unit: UnitOption) => (
                            <option key={unit} value={unit}>{unitLabel(unit)}</option>
                        ))}
                    </select>
                </span>
                {errorMessage}
            </span>
        )
    }

    return (
        <span data-testid={`ingredient-unit-${recipeIngredient.id}`} onClick={handleUnitClick}>
            {formatRecipeAmount(qty, shownUnit)}
            {errorMessage}
        </span>
    )
}

export default IngredientUnitConverter;
