import { useState } from 'react';

import { RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import { massUnits, massUnitConversion, volumeUnits, volumeUnitConversion } from '../../../assets/constants.ts';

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
    const availableUnits = [...massUnits, ...volumeUnits];
    const [selectedQty, setSelectedQty] = useState<number>(qtyOverride ?? recipeIngredient.qty ?? 0);
    const [selectedUnit, setSelectedUnit] = useState<UnitOption>(
        (unitOverride as UnitOption) ?? (recipeIngredient.unit as UnitOption) ?? availableUnits[0]
    );
    const [showUnitDropdown, setShowUnitDropdown] = useState<boolean>(false);

    const density = recipeIngredient.ingredient.density;
    const massUnit = recipeIngredient.ingredient.massUnit;
    const volumeUnit = recipeIngredient.ingredient.volumeUnit;
    const m = massUnitConversion[massUnit ? massUnit : ''];
    const v = volumeUnitConversion[volumeUnit ? volumeUnit : ''];
    const standardDensity = density ? density / m * v : 0;

    const handleUnitClick = (): void => {
        if (density) {
            setShowUnitDropdown(true);
        }
    };

    // 1 tbsp oil, olive --> lbm?

    // 216 g / 1 cup --> kg / gal --> lbm / tbsp
    // 1 kg / 1000 g
    // 16 cup / 1 gal

    // 216 g / 1 cup * 1 kg / 1000 g * 2.2 lbm/ * 16 cup / 256 tbsp = 0.0135 kg / tbsp
    // 0.0135 kg / tbsp
    const convertUnit = (selectedQty: number): number => {
        if ((massUnits as readonly string[]).includes(selectedUnit)) return Math.floor(selectedQty * standardDensity / m);
        else if ((volumeUnits as readonly string[]).includes(selectedUnit)) return Math.floor(selectedQty * standardDensity * v);
        else return 0;
    }

    if (showUnitDropdown) {
        return (
            <div>
                <span className='ingredientQty'>{selectedQty}</span>
                <span className='ingredientUnit'>
                    <select
                        className="ml-2 bg-gray-700 text-white rounded-md p-1"
                        value={selectedUnit}
                        aria-label={`Unit for ${recipeIngredient.ingredient.name}`}
                        onChange={(e) => {
                            setSelectedUnit(e.target.value as UnitOption);
                            setSelectedQty(convertUnit(selectedQty));
                            setShowUnitDropdown(false);
                        }}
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
            </div>
        )
    }

}

export default IngredientUnitConverter;
