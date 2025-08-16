import { Recipe } from '../../../types/MealPlanTypes.ts';
import { mealCategoryColors } from '../../../assets/constants.ts';
import MealTag from './MealTag.tsx';

interface MealOptionListItemProps {
    meal: Recipe;
    selectMeal: (meal: Recipe) => void;
}

function MealOptionListItem({ meal, selectMeal }: MealOptionListItemProps) {
    return (
        <div
            className={`${mealCategoryColors[meal.type]} p-4 text-white rounded-lg cursor-pointer hover:opacity-90 transition-opacity`}
            onClick={() => selectMeal(meal)}
        >
            <div className="flex justify-between items-center">
                <p className="font-medium">{meal.title}</p>
                <p className="text-xs opacity-80">Last used: {new Date(meal.lastAssigned).toLocaleDateString()}</p>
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