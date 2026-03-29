import { useEffect, useRef, useState } from "react";

// TODO: Figure out how to import these types correctly using aliases
import { MealPlan, MealPlanCreate, Recipe, RecipeKind, User } from '../../types/MealPlanTypes.ts';
import { daysOfWeek, undefinedRecipeKindColor } from '../../assets/constants.ts';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid.tsx';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel.tsx';
import RecipePanel from "./RecipePanel/_RecipePanel.tsx";
import CreateRecipeModal from "./CreateRecipeModal/_CreateRecipeModal.tsx";
import { usersAPI } from "../../apiServiceClasses/usersAPI.ts";
import { recipesAPI } from "../../apiServiceClasses/recipesAPI.ts";
import { mealPlanAPI } from "../../apiServiceClasses/mealPlanAPI.ts";
import { MealPlannerStates } from "./_MealPlannerStates.tsx";
import { fetchMealPlans, fetchRecipes, fetchUsers } from "./_MealPlannerFunctions/APIFunctions.tsx";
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
    const {recipes, setRecipes, mealPlans, setMealPlans, showMealSelectionPanel, setShowMealSelectionPanel, showCreateRecipeModal, setShowCreateRecipeModal, selectedCell, setSelectedCell, showRecipePanel, setShowRecipePanel, selectedRecipe, setSelectedRecipe, cellClickBool, setCellClickBool, loading, setLoading, error, setError, dateWeekStartsWith, setDateWeekStartsWith} = MealPlannerStates();

    applyHooks({setCellClickBool, showRecipePanel, showMealSelectionPanel, showCreateRecipeModal});

    return (
        <div id="mealPlanContainer" className="flex flex-col h-full w-full p-6 bg-gray-900 text-white">
            <MealPlanGrid
                setShowMealSelectionPanel={setShowMealSelectionPanel}
                setShowRecipePanel={setShowRecipePanel}
                setSelectedCell={setSelectedCell}
                setSelectedRecipe={setSelectedRecipe}
                getRecipeFromId={getRecipeFromId}
                getMealPlan={getMealPlan}
                getRecipeKindColor={getRecipeKindColorFromRecipe}
                handleCellClick={handleCellClick}
                dateWeekStartsWith={dateWeekStartsWith}
            />

            {/* Meal Selection Side Panel */}
            {showMealSelectionPanel && (() => {
                const numDayOfWeek: number = selectedCell?.date.getDay() ?? 0;
                const mealOfDay: string = selectedCell?.mealOfDay ?? '';
                function handleMealSelect(recipe_id: number, user_id?: number | undefined): void {
                    throw new Error("Function not implemented.");
                }

                return (
                    <MealSelectionPanel
                        setShowMealSelectionPanel={setShowMealSelectionPanel}
                        selectMeal={handleMealSelect}
                        setShowCreateRecipeModal={setShowCreateRecipeModal}
                        getRecipeKindColor={getRecipeKindColorFromRecipe}
                        recipes={recipes}
                        dayOfWeek={daysOfWeek[numDayOfWeek]}
                        mealOfDay={mealOfDay}
                    />
                );
            })()}

            {/* Recipe Details Bottom Panel */}
            {showRecipePanel && selectedRecipe && (() => {
                return (
                    <RecipePanel
                        hidePanel={setShowRecipePanel}
                        changeMeal={handleChangeMeal}
                        getRecipeKindColor={getRecipeKindColorFromRecipe}
                        recipe={selectedRecipe}
                    />
                )
            })()}

            {/* Add Recipe Modal */}
            {showCreateRecipeModal && (
                <CreateRecipeModal
                    setShowCreateRecipeModal={setShowCreateRecipeModal}
                    fetchRecipes={fetchRecipes}
                    recipeKinds={recipeKinds}
                />
            )}
        </div>
    )
};

export default MealPlanner;