import { RecipeIngredient } from '../../types/MealPlanTypes.ts';
import { massUnits, volumeUnits } from '../../assets/constants.ts';
import IngredientUnitConverter from './IngredientUnitConverter.tsx';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

interface IngredientLIProps {
    ingredient: RecipeIngredient;
    index: number;
}

function IngredientLI({ ingredient, index }: IngredientLIProps) {
    const ingredientName = ingredient.ingredient.name;
    const ingredientQualifiers = ingredient.ingredient.qualifiers ? ingredient.ingredient.qualifiers : [];

    return (
        <li key={index}>
            {
                <IngredientUnitConverter ingredient={ingredient} />
                    + ' ' + ingredientName + ', '
                + (ingredientQualifiers ?? []).join(', ')
            }
        </li>
    )
}

export default IngredientLI;