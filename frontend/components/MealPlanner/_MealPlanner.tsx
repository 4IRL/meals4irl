import { MealPlan, MealPlanCreate, Recipe, RecipeKind, User } from '../../types/MealPlanTypes.ts';
import { daysOfWeek } from '../../assets/constants.ts';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid.tsx';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel.tsx';
import RecipePanel from "./RecipePanel/_RecipePanel.tsx";
import CreateRecipeModal from "./CreateRecipeModal/_CreateRecipeModal.tsx";
import { MealPlannerStates } from "./_MealPlannerStates.tsx";
import { fetchMealPlans, fetchRecipes, handleMealSelect } from "./_MealPlannerFunctions/APIFunctions.tsx";
import { closeAllPanels, handleCellClick, handleChangeMeal } from "./_MealPlannerFunctions/UIFunctions.tsx";
import { getMealPlan, getRecipeFromId, getRecipeKindColorFromRecipe } from "./_MealPlannerFunctions/DataFunctions.tsx";
import { applyHooks } from "./_MealPlannerFunctions/useEffectFunctions.tsx";

type MealPlannerProps = {
    fetchUsers: () => void;
    fetchRecipeKinds: () => void;
    users: User[];
    recipeKinds: RecipeKind[];
};

const MealPlanner = ({ users, recipeKinds }: MealPlannerProps) => {
    const {
        recipes, setRecipes,
        mealPlans, setMealPlans,
        showMealSelectionPanel, setShowMealSelectionPanel,
        showCreateRecipeModal, setShowCreateRecipeModal,
        selectedCell, setSelectedCell,
        showRecipePanel, setShowRecipePanel,
        selectedRecipe, setSelectedRecipe,
        cellClickBool, setCellClickBool,
        loading, setLoading,
        error, setError,
        dateWeekStartsWith, setDateWeekStartsWith,
    } = MealPlannerStates();

    const panelSetters = { setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal };
    const baseSetters = { setLoading, setError };

    applyHooks({
        setCellClickBool,
        showRecipePanel,
        showMealSelectionPanel,
        showCreateRecipeModal,
        setRecipes,
        setUsers: () => {},
        setMealPlans,
        setRecipeKinds: () => {},
        dateWeekStartsWith,
        ...panelSetters,
        ...baseSetters,
    });

    const boundGetRecipeFromId = (recipe_id: number) => getRecipeFromId(recipes, recipe_id);
    const boundGetMealPlan = (dayOfWeek: string, mealOfDay: string) => getMealPlan(mealPlans, dayOfWeek, mealOfDay);
    const boundGetRecipeKindColor = (recipe: Recipe) => getRecipeKindColorFromRecipe(recipeKinds, recipe);
    const boundHandleCellClick = (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string) =>
        handleCellClick({ cellClickBool, setSelectedCell, setCellClickBool, setSelectedRecipe, setShowRecipePanel, setShowMealSelectionPanel }, cellDate, mealOfDay, recipe, recipeKindColor);
    const boundHandleChangeMeal = () => handleChangeMeal({ setShowMealSelectionPanel, setShowRecipePanel });
    const boundFetchMealPlans = () => fetchMealPlans({ setMealPlans, dateWeekStartsWith, ...baseSetters });
    const boundFetchRecipes = () => fetchRecipes({ setRecipes, ...baseSetters });

    return (
        <div id="mealPlanContainer" className="flex flex-col h-full w-full p-6 bg-gray-900 text-white">
            <MealPlanGrid
                setShowMealSelectionPanel={setShowMealSelectionPanel}
                setShowRecipePanel={setShowRecipePanel}
                setSelectedCell={setSelectedCell}
                setSelectedRecipe={setSelectedRecipe}
                getRecipeFromId={boundGetRecipeFromId}
                getMealPlan={boundGetMealPlan}
                getRecipeKindColor={boundGetRecipeKindColor}
                handleCellClick={boundHandleCellClick}
                dateWeekStartsWith={dateWeekStartsWith}
            />

            {showMealSelectionPanel && (() => {
                const numDayOfWeek: number = selectedCell?.date.getDay() ?? 0;
                const mealOfDay: string = selectedCell?.mealOfDay ?? '';
                const selectMeal = (recipe_id: number, user_id?: number) =>
                    handleMealSelect(
                        { selectedCell, users, setMealPlans, dateWeekStartsWith, ...baseSetters, ...panelSetters },
                        recipe_id,
                        user_id
                    );

                return (
                    <MealSelectionPanel
                        setShowMealSelectionPanel={setShowMealSelectionPanel}
                        selectMeal={selectMeal}
                        setShowCreateRecipeModal={setShowCreateRecipeModal}
                        getRecipeKindColor={boundGetRecipeKindColor}
                        recipes={recipes}
                        dayOfWeek={daysOfWeek[numDayOfWeek]}
                        mealOfDay={mealOfDay}
                    />
                );
            })()}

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
