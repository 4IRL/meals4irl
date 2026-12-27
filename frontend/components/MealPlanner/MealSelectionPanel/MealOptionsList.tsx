import { Recipe } from '@/types/MealPlanTypes';
import MealOptionListItem from './MealOptionListItem';

interface MealOptionsListProps {
    selectMeal: (recipe_id: number, user_id?: number) => void;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipes: Recipe[];
}

function MealOptionsList({ selectMeal, getRecipeKindColor, recipes }: MealOptionsListProps) {

    return (
        <div id="MealOptionList" className="mb-6 flex-1 min-h-0 overflow-y-auto grid grid-cols-1 content-start gap-2">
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