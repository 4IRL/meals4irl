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
                className={`w-full h-full overflow-hidden p-1 rounded-lg flex items-center justify-center cursor-pointer text-white`}
                style={{ backgroundColor: `${recipeKindColor}` }}
                // The title is cut to fit the row; the recipe panel shows it whole.
                title={recipeTitle}
                onClick={() => handleCellClick(cellDate, mealOfDay, recipe, recipeKindColor)}
            >
                <p className="min-w-0 text-center text-xs leading-tight font-medium line-clamp-2 tall:line-clamp-3 [overflow-wrap:anywhere] sm:text-sm lg:text-base">{recipeTitle}</p>
            </div>
        );
    }

    return (
        <div
            className="bg-gray-700 w-full h-full overflow-hidden p-1 rounded-lg flex items-center justify-center text-gray-300 cursor-pointer hover:bg-gray-600 transition-colors"
            onClick={() => handleCellClick(cellDate, mealOfDay)}
        >
            <p className="min-w-0 text-center text-xs leading-tight font-medium line-clamp-2 tall:line-clamp-3 [overflow-wrap:anywhere] sm:text-sm lg:text-base">Add Meal</p>
        </div>
    );
}

export default MealPlanCell;