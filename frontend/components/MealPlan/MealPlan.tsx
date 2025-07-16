import { useEffect, useState } from "react";
import { X } from 'lucide-react';

import { Recipe } from '../../types/MealPlanTypes.ts';
import { CellPosition  } from '../../types/UITypes.ts';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid.tsx';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel.tsx';
import RecipePanel from "./RecipePanel/_RecipePanel.tsx";

interface MealPlanMap {
    [key: string]: Recipe;
}

const MealPlan = () => {
    // Object with `day-mealType` as keys and Meal Objects as values
    const [mealPlan, setMealPlan] = useState<MealPlanMap>({});

    const [selectedCell, setSelectedCell] = useState<CellPosition | null>(null);

    // Assigning or Creating meals
    const [showMealSelectionPanel, setShowMealSelectionPanel] = useState<boolean>(false);
    const [showAddRecipeModal, setShowAddRecipeModal] = useState<boolean>(false);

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
        setShowAddRecipeModal(false);
    };

    // Close any panels if Escape key is pressed (not really needed in final touchscreen-based app)
    useEffect(() => {
        const handleEsc = (event) => {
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
        const handleClickOutside = (event) => {
            const mealSelectionPanel = document.getElementById('mealSelectionPanelHeader');
            const recipePanel = document.getElementById('recipePanelHeader');

            if (mealSelectionPanel && !mealSelectionPanel.contains(event.target) &&
                recipePanel && !recipePanel.contains(event.target)) {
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
                <MealSelectionPanel hidePanel={setShowMealSelectionPanel} selectMeal={handleMealSelect} addMeal={setShowAddRecipeModal} />
            )
            }
            {/* Bottom Panel for Recipe Details */}
            {showRecipePanel && selectedRecipe && (
                <RecipePanel recipe={selectedRecipe} changeMeal={handleChangeMeal} hidePanel={setShowRecipePanel} />
            )}

            {/* Add Recipe Modal */}
            {showAddRecipeModal && (
                <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-20">
                    <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md border border-gray-700">
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-xl font-bold">Add New Recipe</h3>
                            <button onClick={() => setShowAddRecipeModal(false)} className="p-2 rounded-full hover:bg-gray-700">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="mb-4">
                            <label className="block text-sm font-medium mb-1">Recipe Name</label>
                            <input type="text" className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                        </div>

                        <div className="mb-6">
                            <label className="block text-sm font-medium mb-1">Recipe Type</label>
                            <select className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white">
                                <option value="dairy">Dairy</option>
                                <option value="meat">Meat</option>
                                <option value="veg">Vegetable</option>
                                <option value="other">Other</option>
                            </select>
                        </div>

                        <div className="flex justify-end">
                            <button onClick={() => setShowAddRecipeModal(false)} className="bg-gray-600 text-white px-4 py-2 rounded-lg mr-2 hover:bg-gray-500 transition-colors">
                                Cancel
                            </button>
                            <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors">
                                Add Recipe
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>

    )
}

export default MealPlan;