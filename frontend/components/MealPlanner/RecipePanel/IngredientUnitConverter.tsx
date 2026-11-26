import { useState } from 'react';

import { IngredientConversionResult, RecipeIngredient } from '@/types/MealPlanTypes';
import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { countUnits, massUnitsWithoutX, volumeUnits } from '@/assets/constants';
import { formatQtyUnit, unitLabel } from '@/lib/format';

type MassUnit = typeof massUnitsWithoutX[number];
type VolumeUnit = typeof volumeUnits[number];
type CountUnit = typeof countUnits[number];
type UnitOption = MassUnit | VolumeUnit | CountUnit;

// The convertible families the backend knows. 'x' is how 'ea' is shown, so a
// recipe unit 'x' is normalized to 'ea' and joins the count family. 'ea'
// converts only to mass, through a per-'ea' density.
const unitFamilies: readonly (readonly UnitOption[])[] = [massUnitsWithoutX, volumeUnits, countUnits];

const normalizeUnit = (unit: string): string => (unit === 'x' ? 'ea' : unit);

// Returns the family containing `unit`, or undefined when it is in none.
function familyFor(unit: string): readonly UnitOption[] | undefined {
    return unitFamilies.find((family) => family.some((member) => member === unit));
}

// Derived from unitFamilies so the fallback and the per-family lookup cannot
// drift; its first entry (the first mass unit) is the no-unit fallback.
const allConvertibleUnits: readonly UnitOption[] = unitFamilies.flat();

interface IngredientUnitConverterProps {
    recipeIngredient: RecipeIngredient;
    qtyOverride?: number;
    unitOverride?: string;
}

function IngredientUnitConverter({ recipeIngredient, qtyOverride, unitOverride }: IngredientUnitConverterProps) {
    const [selectedQty, setSelectedQty] = useState<number>(qtyOverride ?? recipeIngredient.qty ?? 0);
    const initialUnit = unitOverride ?? recipeIngredient.unit;
    // Loose `!= null`: both a missing unit and the API's null fall back.
    const [selectedUnit, setSelectedUnit] = useState<UnitOption>(
        (initialUnit != null ? normalizeUnit(initialUnit) : allConvertibleUnits[0]) as UnitOption
    );
    const [showUnitDropdown, setShowUnitDropdown] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    const { density, volumeUnit } = recipeIngredient.ingredient;

    // Offer only targets the backend can actually convert to: the current
    // unit's own family first (same-family conversions need no density), then
    // the family the ingredient's density bridges to, only when one exists. A
    // per-'ea' density bridges mass and count; any other density bridges mass
    // and volume. Volume <-> count is never bridged. A unit in no family gets
    // no targets.
    const sameFamilyUnits: readonly UnitOption[] = familyFor(selectedUnit) ?? [];
    const bridgedFamilies: readonly (readonly UnitOption[])[] =
        volumeUnit === 'ea' ? [massUnitsWithoutX, countUnits] : [massUnitsWithoutX, volumeUnits];
    // Families compare by identity: familyFor returns the shared constant arrays.
    const bridgedUnits: readonly UnitOption[] =
        density && bridgedFamilies.includes(sameFamilyUnits)
            ? bridgedFamilies.find((family) => family !== sameFamilyUnits) ?? []
            : [];
    const availableUnits: readonly UnitOption[] = [...sameFamilyUnits, ...bridgedUnits];

    // A list holding just the current unit offers no conversion.
    const handleUnitClick = (): void => {
        if (availableUnits.length >= 2) {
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
                                {unitLabel(unit)}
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
                {formatQtyUnit(selectedQty, selectedUnit)}
                {error && <p className="text-red-500 text-sm">{error}</p>}
            </div>
        )
    }

}

export default IngredientUnitConverter;
