import { Recipe, RecipeKind } from '../../../types/MealPlanTypes.ts';
import MealOptionListItem from './MealOptionListItem.tsx';

interface MealOptionsListProps {
    selectMeal: (recipe_id: number, user_id?: number) => void;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipes: Recipe[];
}

function MealOptionsList({ selectMeal, getRecipeKindColor, recipes }: MealOptionsListProps) {

    return (
        <div id="MealOptionList" className="mb-6 grid grid-cols-1 gap-2">
            {recipes.map((recipe: Recipe) => {
                return (
                    <MealOptionListItem
                        key={recipe.id}
                        selectMeal={selectMeal}
                        recipe={recipe}
                        recipeKindColor={getRecipeKindColor(recipe)}
                    />
                );
            })}
        </div>
    )
}

export default MealOptionsList;