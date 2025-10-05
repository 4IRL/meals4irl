import { MealPlan, MealPlanCreate, Recipe } from '../../../types/MealPlanTypes.ts';

interface MealPlanCellProps {
    setShowMealSelectionPanel: (show: boolean) => void;
    setShowRecipePanel: (show: boolean) => void;
    setSelectedCell: (plan: MealPlan | MealPlanCreate) => void;
    setSelectedRecipe: (recipe: Recipe | null) => void;
    dateWeekStartsWith: Date;
    dayOffset: number;
    mealOfDay: string;
    recipe: Recipe | null;
    recipeKindColor?: string;
}

const MealPlanCell = ({ setShowMealSelectionPanel, setShowRecipePanel, setSelectedCell, setSelectedRecipe, dateWeekStartsWith, dayOffset, mealOfDay, recipe, recipeKindColor }: MealPlanCellProps) => {

    const weekStart: Date = new Date(dateWeekStartsWith);
    const cellDate: Date = weekStart
    cellDate.setDate(weekStart.getDate() + dayOffset)
    const recipeTitle: string | undefined = recipe?.title;

    if (recipe && recipeKindColor) {
        return (
            <div
                className={`w-full h-full rounded-lg flex items-center justify-center cursor-pointer text-white`}
                style={{ backgroundColor: `${recipeKindColor}` }}
                onClick={() => {
                    setSelectedRecipe(recipe);
                    setShowRecipePanel(true);
                }}
            >
                <p className="text-md font-medium">{recipeTitle}</p>
            </div>
        );
    }

    return (
        <div
            className="bg-gray-700 w-full h-full rounded-lg flex items-center justify-center text-gray-300 cursor-pointer hover:bg-gray-600 transition-colors"
            onClick={() => {
                setShowMealSelectionPanel(true);
                setSelectedCell({
                    date: cellDate,
                    mealOfDay: mealOfDay,
                });
            }}
        >
            <p className="text-md font-medium">Add Meal</p>
        </div>
    );
}

export default MealPlanCell;