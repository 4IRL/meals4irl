import { ChangeEvent, useEffect, useState } from 'react';

import { RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import { massUnits, massUnitConversion, volumeUnits, volumeUnitConversion } from '../../../assets/constants.ts';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
type UnitOption = MassUnit | VolumeUnit;
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

interface IngredientUnitConverterProps {
    recipeIngredient: RecipeIngredient;
}

// TODO: Selection is changing all instances of IngredientUnitConverter, not just the one clicked
function IngredientUnitConverter({ recipeIngredient }: IngredientUnitConverterProps) {
    const [selectedQty, setSelectedQty] = useState<number>(recipeIngredient.qty ?? 0);
    const [selectedUnit, setSelectedUnit] = useState<UnitOption>(
        (recipeIngredient.unit as UnitOption) ?? massUnits[0]
    );
    const [showUnitDropdown, setShowUnitDropdown] = useState<boolean>(false);

    const density = recipeIngredient.ingredient.density;
    const massUnit = recipeIngredient.ingredient.massUnit;
    const volumeUnit = recipeIngredient.ingredient.volumeUnit;
    const m = massUnitConversion[massUnit ? massUnit : ''];
    const v = volumeUnitConversion[volumeUnit ? volumeUnit : ''];
    const standardDensity = density ? density / m * v : 0;

    const units = [...massUnits, ...volumeUnits];

    // 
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
        if (massUnits.includes(selectedUnit)) return Math.floor(selectedQty * standardDensity / m);
        else if (volumeUnits.includes(selectedUnit)) return Math.floor(selectedQty * standardDensity * v);
        else return 0;
    }

    // If unit selection is changed on Ingredient, updated values
    // useEffect(() => {
    //     const handleUnitSelect = (e: ChangeEvent<HTMLSelectElement>): void => {
    //         setSelectedUnit(e.target.value);
    //         setSelectedQty(convertUnit(selectedQty));
    //         setShowUnitDropdown(false);
    //     };

    //     window.addEventListener('change', handleUnitSelect);

    //     return () => {
    //         window.removeEventListener('change', handleUnitSelect);
    //     };
    // }, [selectedUnit]);


    if (showUnitDropdown) {
        return (
            <div>
                <span className='ingredientQty'>{selectedQty}</span>
                <span className='ingredientUnit'>
                    <select
                        className="ml-2 bg-gray-700 text-white rounded-md p-1"
                        value={selectedUnit}
                        onChange={(e) => {
                            setSelectedUnit(e.target.value as UnitOption);
                            setSelectedQty(convertUnit(selectedQty));
                            setShowUnitDropdown(false);
                        }}
                        onBlur={() => setShowUnitDropdown(false)}
                        autoFocus
                    >
                        {units.map((unit: UnitOption, index: number) => (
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
            <div className="mr-2" onClick={() => handleUnitClick()}>
                {selectedQty}{selectedUnit == 'x' ? '' : ' '}{selectedUnit}
            </div>
        )
    }

}

export default IngredientUnitConverter;