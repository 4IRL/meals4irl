import { Recipe } from '@/types/MealPlanTypes';

interface MealOptionListItemProps {
    selectMeal: (recipe_id: number, user_id?: number) => void;
    recipe: Recipe;
    recipeKindColor: string | undefined;
}

function MealOptionListItem({ selectMeal, recipe, recipeKindColor }: MealOptionListItemProps) {
    return (
        <div
            className={`p-4 text-white rounded-lg cursor-pointer hover:opacity-90 transition-opacity`}
            style={{ backgroundColor: `${recipeKindColor}` }}
            onClick={() => selectMeal(recipe.id)}
        >
            <div className="flex flex-wrap justify-between items-center gap-x-4">
                <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{recipe.title}</p>
                <p className="text-xs opacity-80">Last assigned: {new Date(recipe.lastAssigned).toLocaleDateString()}</p>
            </div>
            {/* TODO 05/DD/25 suggestion from EM: Add "tags" (e.g. 'cheesy', 'creamy', etc) by which to allow user to filter meals by desire too */}
            {/* <div className="mealTagsContainer flex-row flex-start">
                {meal.tags?.map((tag: string, index: number) => (
                    <MealTag key={index} tagText={tag} />
                ))}
            </div> */}
        </div>
    )
}

export default MealOptionListItem;