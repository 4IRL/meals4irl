import { RecipeIngredient } from '@/types/MealPlanTypes';
import { massUnits, volumeUnits } from '@/assets/constants';
import IngredientUnitConverter from './IngredientUnitConverter';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

interface IngredientLIProps {
    recipeIngredient: RecipeIngredient;
}

function IngredientLI({ recipeIngredient }: IngredientLIProps) {
    const ingredientName = recipeIngredient.ingredient.name;
    const ingredientQualifiers = recipeIngredient.ingredient.qualifiers ? recipeIngredient.ingredient.qualifiers : [];

    return (
        <div className='flex items-center'>
            <IngredientUnitConverter
                recipeIngredient={recipeIngredient}
            />
            {' '}{ingredientName}
            {ingredientQualifiers.length > 0 && ', ' + ingredientQualifiers.join(', ')}
        </div>
    )
}

export default IngredientLI;