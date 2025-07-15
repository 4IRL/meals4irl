import { RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import { massUnits, volumeUnits } from '../../../assets/constants.ts';
import IngredientUnitConverter from './IngredientUnitConverter.tsx';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

interface IngredientLIProps {
    ingredient: RecipeIngredient;
    index: number;
}

function InstructionsLI({ ingredient, index }: IngredientLIProps) {
    const ingredientName = ingredient.ingredient.name;
    const ingredientQualifiers = ingredient.ingredient.qualifiers ? ingredient.ingredient.qualifiers : [];

    return (
        <div className='flex items-center'>
            <IngredientUnitConverter key={index} ingredient={ingredient} />
            {' '}{ingredientName}
            {ingredientQualifiers.length > 0 && ', ' + ingredientQualifiers.join(', ')}
        </div>
    )
}

export default InstructionsLI;