import { useEffect, useState } from "react";

// TODO: Figure out how to import these types correctly using aliases
import { Recipe } from '../../types/MealPlanTypes.ts';
import { CellPosition } from '../../types/UITypes.ts';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid.tsx';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel.tsx';
import RecipePanel from "./RecipePanel/_RecipePanel.tsx";
import CreateRecipeModal from "./CreateRecipeModal/_CreateRecipeModal.tsx";

interface MealPlanMap {
    [key: string]: Recipe;
}

const MealPlan = () => {
    // Object with `day-mealCategory` as keys and Meal Objects as values
    const [mealPlan, setMealPlan] = useState<MealPlanMap>({});

    const [selectedCell, setSelectedCell] = useState<CellPosition | null>(null);

    // Assigning or Creating meals
    const [showMealSelectionPanel, setShowMealSelectionPanel] = useState<boolean>(false);
    const [showCreateRecipeModal, setShowCreateRecipeModal] = useState<boolean>(false);

    // Read or Update meals
    const [showRecipePanel, setShowRecipePanel] = useState<boolean>(false);
    const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);

    // Once user selects a meal from the side panel list, adjust mealPlan Object accordingly
    const handleMealSelect = (recipe: Recipe): void => {
        if (selectedCell) {
            const key = `${selectedCell.day}-${selectedCell.mealType}`;
            setMealPlan({
                ...mealPlan,
                [key]: recipe
            });
            setShowMealSelectionPanel(false);
        }
    };

    // If user had a meal selected and elects to change it, close recipe panel and offer selection panel
    const handleChangeMeal = (): void => {
        setShowRecipePanel(false);
        setShowMealSelectionPanel(true);
    };

    const closeAllPanels = (): void => {
        setShowMealSelectionPanel(false);
        setShowRecipePanel(false);
        setShowCreateRecipeModal(false);
    };


    // Close any panels if Escape key is pressed (not really needed in final touchscreen-based app)
    useEffect(() => {
        const handleEsc = (event: { key: string; }) => {
            if (event.key === 'Escape') {
                closeAllPanels();
            }
        };

        window.addEventListener('keydown', handleEsc);

        return () => {
            window.removeEventListener('keydown', handleEsc);
        };
    }, []);

    // TODO: Close all panels if user clicks outside of them
    // https://react.dev/reference/react/useRef
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const mealSelectionPanel = document.getElementById('mealSelectionPanelHeader');
            const recipePanel = document.getElementById('recipePanelHeader');

            if (mealSelectionPanel && !mealSelectionPanel.contains(event.target as Node) &&
                recipePanel && !recipePanel.contains(event.target as Node)) {
                closeAllPanels();
            }
        };

        window.addEventListener('click', handleClickOutside);

        return () => {
            window.removeEventListener('click', handleClickOutside);
        };
    }, []);

    return (
        <div id="mealPlanContainer" className="flex flex-col h-full w-full p-6 bg-gray-900 text-white">
            <MealPlanGrid
                mealPlan={mealPlan}
                setSelectedCell={setSelectedCell}
                showMealSelectionPanel={showMealSelectionPanel}
                setShowMealSelectionPanel={setShowMealSelectionPanel}
                showRecipePanel={showRecipePanel}
                setShowRecipePanel={setShowRecipePanel}
                setSelectedRecipe={setSelectedRecipe}
            />

            {/* Meal Selection Side Panel */}
            {showMealSelectionPanel && (
                <MealSelectionPanel
                    setShowMealSelectionPanel={setShowMealSelectionPanel}
                    selectMeal={handleMealSelect}
                    setShowCreateRecipeModal={setShowCreateRecipeModal}
                />
            )
            }
            {/* Bottom Panel for Recipe Details */}
            {showRecipePanel && selectedRecipe && (
                <RecipePanel
                    recipe={selectedRecipe}
                    changeMeal={handleChangeMeal}
                    hidePanel={setShowRecipePanel}
                />
            )}

            {/* Add Recipe Modal */}
            {showCreateRecipeModal && (
                <CreateRecipeModal setShowCreateRecipeModal={setShowCreateRecipeModal} />
            )}
        </div>
    )
}

export default MealPlan;