import { RecipeIngredient } from '@/types/MealPlanTypes';
import IngredientUnitConverter from './IngredientUnitConverter';
import type { RecipeUnits } from './useRecipeUnits';

interface IngredientLIProps {
    recipeIngredient: RecipeIngredient;
    units: RecipeUnits;
}

function IngredientLI({ recipeIngredient, units }: IngredientLIProps) {
    const ingredientName = recipeIngredient.ingredient.name;
    const ingredientQualifiers = recipeIngredient.ingredient.qualifiers ? recipeIngredient.ingredient.qualifiers : [];

    return (
        <div>
            <IngredientUnitConverter
                recipeIngredient={recipeIngredient}
                units={units}
            />
            {' '}{ingredientName}
            {ingredientQualifiers.length > 0 && ', ' + ingredientQualifiers.join(', ')}
        </div>
    )
}

export default IngredientLI;