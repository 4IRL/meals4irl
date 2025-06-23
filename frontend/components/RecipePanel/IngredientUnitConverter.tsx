import { useState } from 'react';

import { RecipeIngredient } from '../../types/MealPlanTypes.ts';
import { massUnits, massUnitConversion, volumeUnits, volumeUnitConversion } from '../../assets/constants.ts';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
type UnitOption = MassUnit | VolumeUnit;
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

interface IngredientUnitConverterProps {
    ingredient: RecipeIngredient;
}


function IngredientUnitConverter( {ingredient}: IngredientUnitConverterProps) {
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
        if (density) {
            setShowUnitDropdown(true);
        }
    };

    const handleUnitSelect = (unit: UnitOption): void => {
        setSelectedUnit(unit);
        setSelectedQty(convertUnit(selectedQty));
        setShowUnitDropdown(false);
    };

    // 1 tbsp oil, olive --> lbm?

    // 216 g / 1 cup --> kg / gal --> lbm / tbsp
    // 1 kg / 1000 g
    // 16 cup / 1 gal

    // 216 g / 1 cup * 1 kg / 1000 g * 2.2 lbm/ * 16 cup / 256 tbsp = 0.0135 kg / tbsp
    // 0.0135 kg / tbsp
    const convertUnit = (selectedQty: number): number => {
        if (massUnits.includes(selectedUnit)) return selectedQty*standardDensity/m;
        else if(volumeUnits.includes(selectedUnit)) return selectedQty*standardDensity*v;
        else return 0;
    }

    if (showUnitDropdown) {
        return (
            <div>
                <span className='ingredientQty'>{selectedQty}</span>
                <span className='ingredientUnit'>
                    <input type='select'>
                        {units.map((unit: UnitOption, index: number) => (
                            <option key={index} onClick={() => handleUnitSelect(unit)}>
                                {unit}
                            </option>
                        ))}
                    </input>
                </span>
            </div>
        )
    } else {
        return (
            <div onClick={() => handleUnitClick()}>
                {selectedQty + selectedUnit == 'x' ? '' : ' ' + selectedUnit}
            </div>
        )
    }
}

export default IngredientUnitConverter;