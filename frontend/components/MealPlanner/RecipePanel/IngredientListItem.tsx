import { RecipeIngredient } from '@/types/MealPlanTypes';
import IngredientUnitConverter from './IngredientUnitConverter';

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