import { Recipe } from '@/types/MealPlanTypes';

interface MealPlanCellProps {
    handleCellClick: (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string) => void
    dateWeekStartsWith: Date;
    dayOffset: number;
    mealOfDay: string;
    recipe: Recipe | null;
    recipeKindColor?: string;
    leftover?: boolean;
}

const MealPlanCell = ({ handleCellClick, dateWeekStartsWith, dayOffset, mealOfDay, recipe, recipeKindColor, leftover = false }: MealPlanCellProps) => {

    const weekStart: Date = new Date(dateWeekStartsWith);
    const cellDate: Date = weekStart
    cellDate.setDate(weekStart.getDate() + dayOffset)
    // A leftover shows "<abbreviation> LO", or "<title> LO" when the recipe has
    // no abbreviation (`||` also covers a blank one).
    const recipeTitle: string | undefined = recipe
        ? (leftover ? `${recipe.abbreviation || recipe.title} LO` : recipe.title)
        : undefined;

    if (recipe && recipeKindColor) {
        return (
            <div
                className={`w-full h-full rounded-lg flex items-center justify-center cursor-pointer text-white`}
                style={{ backgroundColor: `${recipeKindColor}` }}
                onClick={() => handleCellClick(cellDate, mealOfDay, recipe, recipeKindColor)}
            >
                <p className="text-md font-medium">{recipeTitle}</p>
            </div>
        );
    }

    return (
        <div
            className="bg-gray-700 w-full h-full rounded-lg flex items-center justify-center text-gray-300 cursor-pointer hover:bg-gray-600 transition-colors"
            onClick={() => handleCellClick(cellDate, mealOfDay)}
        >
            <p className="text-md font-medium">Add Meal</p>
        </div>
    );
}

export default MealPlanCell;