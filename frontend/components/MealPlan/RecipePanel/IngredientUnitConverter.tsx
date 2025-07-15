import { useEffect, useState } from 'react';

import { RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import { massUnits, massUnitConversion, volumeUnits, volumeUnitConversion } from '../../../assets/constants.ts';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
type UnitOption = MassUnit | VolumeUnit;
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

interface IngredientUnitConverterProps {
    ingredient: RecipeIngredient;
}

// TODO: Selection is changing all instances of IngredientUnitConverter, not just the one clicked
function IngredientUnitConverter({ ingredient }: IngredientUnitConverterProps) {
    const [selectedQty, setSelectedQty] = useState<number>(ingredient.qty);
    const [selectedUnit, setSelectedUnit] = useState<UnitOption>(ingredient.unit);
    const [showUnitDropdown, setShowUnitDropdown] = useState<boolean>(false);

    const density = ingredient.ingredient.density;
    const densityUnit = ingredient.ingredient.densityUnit;
    const densityMassUnit = densityUnit?.split('/')[0];
    const m = massUnitConversion[densityMassUnit ? densityMassUnit : ''];
    const densityVolumeUnit = densityUnit?.split('/')[1];
    const v = volumeUnitConversion[densityVolumeUnit ? densityVolumeUnit : ''];
    const standardDensity = density ? density / m * v : 0;

    const units = [...massUnits, ...volumeUnits];

    // 
    const handleUnitClick = (): void => {
        console.log(density)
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
        console.log(standardDensity)
        if (massUnits.includes(selectedUnit)) return Math.floor(selectedQty * standardDensity / m);
        else if (volumeUnits.includes(selectedUnit)) return Math.floor(selectedQty * standardDensity * v);
        else return 0;
    }

    // If unit selection is changed on Ingredient, updated values
    useEffect(() => {
        const handleUnitSelect = (event): void => {
            setSelectedUnit(event.target.value);
            setSelectedQty(convertUnit(selectedQty));
            setShowUnitDropdown(false);
            console.log(selectedQty);
            console.log(selectedUnit);
            console.log(showUnitDropdown);
        };

        window.addEventListener('change', handleUnitSelect);

        return () => {
            window.removeEventListener('change', handleUnitSelect);
        };
    }, [selectedUnit]);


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