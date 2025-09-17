import { Recipe } from '../../../types/MealPlanTypes.ts';

interface MealPlanCellProps {
    clickCell: () => void;
    recipeTitle?: string | undefined;
    recipeKindColor?: string | undefined;
}

function MealPlanCell({ clickCell, recipeTitle, recipeKindColor }: MealPlanCellProps) {

    // const mealPlanCell: MealPlanCell | undefined = getMealCell(day, mealOfDay);

    // if (mealPlanCell) {
    //     const recipeId: number | undefined = mealPlanCell?.recipe_id;
    //     const recipe: Recipe | null = getRecipe(recipeId)

    //     if (recipe) {
    //         return (
    //             <div
    //                 className={`w-full h-full rounded-lg flex items-center justify-center text-white`}
    //                 style={{ backgroundColor: `${recipeKindColor}` }}
    //                 onClick={() => clickCell(day, mealOfDay)}
    //             >
    //                 <p className="text-sm font-medium">{recipeTitle}</p>
    //             </div>
    //         );
    //     }
    // }

    return (
        <div
            className="bg-gray-700 w-full h-full rounded-lg flex items-center justify-center text-gray-300 cursor-pointer hover:bg-gray-600 transition-colors"
            // onClick={() => clickCell(day, mealOfDay)}
        >
            <p className="text-sm font-medium">Add Meal</p>
        </div>
    );
}

export default MealPlanCell;