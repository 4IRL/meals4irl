import { Recipe } from '@/types/MealPlanTypes';
import { RecipeIngredient } from '@/types/MealPlanTypes';
import IngredientLI from './IngredientListItem';
import type { RecipeUnits } from './useRecipeUnits';

interface IngredientsListProps {
    recipe: Recipe;
    units: RecipeUnits;
}

const IngredientsList = ({ recipe, units }: IngredientsListProps) => {
    return (
        <div className="mb-6">
            <h3 className="text-lg font-medium mb-3 text-indigo-400">
                Ingredients
            </h3>
            <ul className="list-disc pl-5 space-y-1">
                {recipe.recipeIngredients?.map((recipeIngredient: RecipeIngredient) => (
                    <li
                        key={recipeIngredient.id}
                        className="text-gray-300"
                    >
                        <IngredientLI
                            recipeIngredient={recipeIngredient}
                            units={units}
                        />
                    </li>
                ))}
            </ul>
        </div>
    )
}

export default IngredientsList;