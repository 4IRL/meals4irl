import { Recipe, RecipeKind, User } from '@/types/MealPlanTypes';
import { daysOfWeek } from '@/assets/constants';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel';
import RecipePanel from "./RecipePanel/_RecipePanel";
import CreateRecipeModal from "./CreateRecipeModal/_CreateRecipeModal";
import { MealPlannerStates } from "./_MealPlannerStates";
import { fetchMealPlans, fetchRecipes, handleMealSelect } from "./_MealPlannerFunctions/APIFunctions";
import { handleCellClick, handleChangeMeal } from "./_MealPlannerFunctions/UIFunctions";
import { getMealPlan, getRecipeFromId, getRecipeKindColorFromRecipe } from "./_MealPlannerFunctions/DataFunctions";
import { useApplyHooks } from "./_MealPlannerFunctions/useEffectFunctions";

type MealPlannerProps = {
    users: User[];
    recipeKinds: RecipeKind[];
};

const MealPlanner = ({ users, recipeKinds }: MealPlannerProps) => {
    const {
        recipes, setRecipes,
        mealPlans, setMealPlans,
        mealPlansLoading, setMealPlansLoading,
        mealPlansError, setMealPlansError,
        showMealSelectionPanel, setShowMealSelectionPanel,
        showCreateRecipeModal, setShowCreateRecipeModal,
        selectedCell, setSelectedCell,
        showRecipePanel, setShowRecipePanel,
        selectedRecipe, setSelectedRecipe,
        cellClickBool, setCellClickBool,
        dateWeekStartsWith,
    } = MealPlannerStates();

    const panelSetters = { setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal };

    useApplyHooks({
        setCellClickBool,
        showRecipePanel,
        showMealSelectionPanel,
        showCreateRecipeModal,
        setRecipes,
        setMealPlans,
        setMealPlansLoading,
        setMealPlansError,
        dateWeekStartsWith,
        ...panelSetters,
    });

    // Every meal-plan fetch reports failure; only the paths that replace the cells
    // (initial load, week change, Retry) also drive the loading placeholder.
    const mealPlanFetchSetters = { setMealPlans, setError: setMealPlansError, dateWeekStartsWith };
    const mealPlanFetchWithLoading = { ...mealPlanFetchSetters, setLoading: setMealPlansLoading };

    const boundGetRecipeFromId = (recipe_id: number) => getRecipeFromId(recipes, recipe_id);
    const boundGetMealPlan = (dayOfWeek: string, mealOfDay: string) => getMealPlan(mealPlans, dayOfWeek, mealOfDay);
    const boundGetRecipeKindColor = (recipe: Recipe) => getRecipeKindColorFromRecipe(recipeKinds, recipe);
    const boundHandleCellClick = (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string) =>
        handleCellClick({ cellClickBool, setSelectedCell, setCellClickBool, setSelectedRecipe, setShowRecipePanel, setShowMealSelectionPanel }, cellDate, mealOfDay, recipe, recipeKindColor);
    const boundHandleChangeMeal = () => handleChangeMeal({ setShowMealSelectionPanel, setShowRecipePanel });
    const boundFetchRecipes = () => fetchRecipes({ setRecipes });
    const boundRetryFetchMealPlans = () => fetchMealPlans(mealPlanFetchWithLoading);

    const numDayOfWeek: number = selectedCell ? new Date(selectedCell.date).getDay() : 0;
    const mealOfDay: string = selectedCell?.mealOfDay ?? '';
    // No setLoading on this path: the post-create refetch must not swap the cells
    // for the loading placeholder on every meal pick. A failed refetch still
    // surfaces through setError, since the cells really are stale at that point.
    const boundSelectMeal = (recipe_id: number, user_id?: number) =>
        handleMealSelect(
            { selectedCell, users, ...mealPlanFetchSetters, ...panelSetters },
            recipe_id,
            user_id
        );

    return (
        <div id="mealPlanContainer" className="flex flex-col h-full w-full p-6 bg-gray-900 text-white">
            <MealPlanGrid
                getRecipeFromId={boundGetRecipeFromId}
                getMealPlan={boundGetMealPlan}
                getRecipeKindColor={boundGetRecipeKindColor}
                handleCellClick={boundHandleCellClick}
                dateWeekStartsWith={dateWeekStartsWith}
                mealPlansLoading={mealPlansLoading}
                mealPlansError={mealPlansError}
                retryFetchMealPlans={boundRetryFetchMealPlans}
            />

            {showMealSelectionPanel && (
                <MealSelectionPanel
                    setShowMealSelectionPanel={setShowMealSelectionPanel}
                    selectMeal={boundSelectMeal}
                    setShowCreateRecipeModal={setShowCreateRecipeModal}
                    getRecipeKindColor={boundGetRecipeKindColor}
                    recipes={recipes}
                    dayOfWeek={daysOfWeek[numDayOfWeek]}
                    mealOfDay={mealOfDay}
                />
            )}

            {showRecipePanel && selectedRecipe && (
                <RecipePanel
                    hidePanel={setShowRecipePanel}
                    changeMeal={boundHandleChangeMeal}
                    getRecipeKindColor={boundGetRecipeKindColor}
                    recipe={selectedRecipe}
                />
            )}

            {showCreateRecipeModal && (
                <CreateRecipeModal
                    setShowCreateRecipeModal={setShowCreateRecipeModal}
                    fetchRecipes={boundFetchRecipes}
                    recipeKinds={recipeKinds}
                />
            )}
        </div>
    );
};

export default MealPlanner;
