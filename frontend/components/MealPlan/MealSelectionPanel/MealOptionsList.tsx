import { Recipe } from '../../../types/MealPlanTypes.ts';
import MealOptionListItem from './MealOptionListItem.tsx';

interface MealOptionsListProps {
    meals: Recipe[];
    selectMeal: (meal: Recipe) => void;
}

function MealOptionsList({ meals, selectMeal }: MealOptionsListProps) {
    return (
        <div id="MealOptionList" className="mb-6 grid grid-cols-1 gap-2">
            {meals.map((meal: Recipe, index: number) => (
                <MealOptionListItem 
            key={meal.id} meal={meal} selectMeal={selectMeal} />
            ))}
        </div>
    )
}

export default MealOptionsList;