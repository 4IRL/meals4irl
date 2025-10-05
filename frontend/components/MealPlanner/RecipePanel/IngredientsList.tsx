import { Recipe } from '../../../types/MealPlanTypes.ts';
import { RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import IngredientLI from './IngredientListItem.tsx';

interface IngredientsListProps {
    recipe: Recipe;
}

const IngredientsList = ({ recipe }: IngredientsListProps) => {
    return (
        <div className="mb-6">
            <h3 className="text-lg font-medium mb-3 text-indigo-400">
                Ingredients
            </h3>
            <ul className="list-disc pl-5 space-y-1">
                {recipe.recipeIngredients?.map((recipeIngredient: RecipeIngredient, index: number) => (
                    <li
                        key={index}
                        className="text-gray-300"
                    >
                        <IngredientLI
                            recipeIngredient={recipeIngredient}
                            index={index}
                        />
                    </li>
                ))}
            </ul>
        </div>
    )
}

export default IngredientsList;