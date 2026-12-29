import { Recipe } from '@/types/MealPlanTypes';
import MealOptionListItem from './MealOptionListItem';

interface MealOptionsListProps {
    selectMeal: (recipe_id: number, user_id?: number) => void;
    saving: boolean;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipes: Recipe[];
}

function MealOptionsList({ selectMeal, saving, getRecipeKindColor, recipes }: MealOptionsListProps) {

    return (
        <div
            id="MealOptionList"
            aria-busy={saving}
            className={`mb-6 flex-1 min-h-0 overflow-y-auto grid grid-cols-1 content-start gap-2 transition-opacity ${saving ? 'opacity-40 pointer-events-none' : ''}`}
        >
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