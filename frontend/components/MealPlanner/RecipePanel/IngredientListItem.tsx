import { RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import { massUnits, volumeUnits } from '../../../assets/constants.ts';
import IngredientUnitConverter from './IngredientUnitConverter.tsx';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

interface IngredientLIProps {
    recipeIngredient: RecipeIngredient;
    index: number;
}

function IngredientLI({ recipeIngredient, index }: IngredientLIProps) {
    const ingredientName = recipeIngredient.name;
    const ingredientQualifiers = recipeIngredient.qualifiers ? recipeIngredient.qualifiers : [];

    return (
        <div className='flex items-center'>
            <IngredientUnitConverter
                key={index}
                recipeIngredient={recipeIngredient}
            />
            {' '}{ingredientName}
            {ingredientQualifiers.length > 0 && ', ' + ingredientQualifiers.join(', ')}
        </div>
    )
}

export default IngredientLI;