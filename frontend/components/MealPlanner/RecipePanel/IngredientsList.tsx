import { Recipe } from '@/types/MealPlanTypes';
import { RecipeIngredient } from '@/types/MealPlanTypes';
import IngredientLI from './IngredientListItem';
import SubstituteChoices from './SubstituteChoices';
import type { RecipeUnits } from './useRecipeUnits';

interface IngredientsListProps {
    recipe: Recipe;
    // The same lines with the cook's swaps, as they are shown.
    used: Recipe;
    onUse: (lineId: number, substituteId: number | null) => void;
    units: RecipeUnits;
}

const IngredientsList = ({ recipe, used, onUse, units }: IngredientsListProps) => {
    return (
        <div className="mb-6">
            <h3 className="text-lg font-medium mb-3 text-indigo-400">
                Ingredients
            </h3>
            <ul className="list-disc pl-5 space-y-1">
                {recipe.recipeIngredients?.map((line: RecipeIngredient) => {
                    const shown = used.recipeIngredients?.find(({ id }) => id === line.id) ?? line;
                    // Keyed on the ingredient: an open unit list belongs to the one it was opened on.
                    const item = <IngredientLI key={shown.ingredient_id} recipeIngredient={shown} units={units} />;
                    return (
                        <li key={line.id} className="text-gray-300">
                            {line.substitutes?.length ? (
                                <SubstituteChoices line={line} used={shown} onUse={substituteId => onUse(line.id, substituteId)}>
                                    {item}
                                </SubstituteChoices>
                            ) : item}
                        </li>
                    );
                })}
            </ul>
        </div>
    )
}

export default IngredientsList;