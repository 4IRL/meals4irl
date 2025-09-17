import { useEffect, useState } from "react";

// TODO: Figure out how to import these types correctly using aliases
import { MealPlan, Recipe, RecipeKind } from '../../types/MealPlanTypes.ts';
import { daysOfWeek, undefinedRecipeKindColor } from '../../assets/constants.ts';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid.tsx';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel.tsx';
import RecipePanel from "./RecipePanel/_RecipePanel.tsx";
import CreateRecipeModal from "./CreateRecipeModal/_CreateRecipeModal.tsx";
import { recipeKindsAPI } from "../../apiServiceClasses/recipeKindsAPI.ts";
import { recipesAPI } from "../../apiServiceClasses/recipesAPI.ts";

const MealPlanner = () => {
    const [recipes, setRecipes] = useState<Recipe[]>([]);
    const [recipeKinds, setRecipeKinds] = useState<RecipeKind[]>([]);

    // Assigning or Creating meals
    const [showMealSelectionPanel, setShowMealSelectionPanel] = useState<boolean>(false);
    const [showCreateRecipeModal, setShowCreateRecipeModal] = useState<boolean>(false);

    // Read or Update meals
    const [selectedCell, setSelectedCell] = useState<MealPlan | null>(null);

    // Recipe Panel
    const [showRecipePanel, setShowRecipePanel] = useState<boolean>(false);
    const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);


    // Once user selects a meal from the side panel list, adjust the corresponding MealPlan Object accordingly
    const handleMealSelect = (recipe_id: number): void => {
        console.log("Assigning recipe: ", recipe_id)
        // const mealPlanCell: MealPlan | undefined = getMealCell(day, mealOfDay);

        // if (selectedCell) {
        //     const key = `${selectedCell.day}-${selectedCell.mealType}`;
        //     setMealPlan({
        //         ...mealPlan,
        //         [key]: recipe_id
        //     });
        //     setShowMealSelectionPanel(false);
        // }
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

    const fetchRecipes = async () => {
        try {
            // const recipeTitlesAndKindIds = await recipesAPI.getRecipeTitlesAndKindIds();
            const recipes = await recipesAPI.getRecipes();
            setRecipes(recipes);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load recipes');
            console.error('Load recipes error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    };

    const fetchRecipeKinds = async () => {
        try {
            const recipeKinds = await recipeKindsAPI.getRecipeKinds();
            setRecipeKinds(recipeKinds);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load recipe kinds');
            console.error('Load recipe kinds error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    };

    // Initialize on-load
    useEffect(() => {
        fetchRecipes();
        fetchRecipeKinds();
    }, []);


    const getRecipeFromId = (recipe_id: number | undefined): Recipe | null => {
        return recipes.find(recipe => recipe.id === recipe_id) ?? null;
    }

    const getRecipeKindColorFromRecipe = (recipe: Recipe): string => {
        const kind = recipeKinds.find(recipeKind => recipeKind.id === recipe.recipe_kind_id);
        const recipeKindColor = kind ? kind.color : undefinedRecipeKindColor;
        return recipeKindColor
    }

    return (
        <div id="mealPlanContainer" className="flex flex-col h-full w-full p-6 bg-gray-900 text-white">
            <MealPlanGrid
                setShowMealSelectionPanel={setShowMealSelectionPanel}
                setShowRecipePanel={setShowRecipePanel}
                setSelectedRecipe={setSelectedRecipe}
                getRecipe={getRecipeFromId}
                getRecipeKindColor={getRecipeKindColorFromRecipe}
                recipeTitles={recipes.map(recipe => recipe.title)}
                showMealSelectionPanel={showMealSelectionPanel}
                showRecipePanel={showRecipePanel}
            />

            {/* Meal Selection Side Panel */}
            {showMealSelectionPanel && (
                <MealSelectionPanel
                    setShowMealSelectionPanel={setShowMealSelectionPanel}
                    selectMeal={handleMealSelect}
                    setShowCreateRecipeModal={setShowCreateRecipeModal}
                    getRecipeKindColor={getRecipeKindColorFromRecipe}
                    recipes={recipes}
                    day={daysOfWeek[selectedCell?.date.getDay() ?? 0]}
                    meal={selectedCell?.mealOfDay ?? ''}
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
                <CreateRecipeModal
                    setShowCreateRecipeModal={setShowCreateRecipeModal}
                    recipeKinds={recipeKinds}
                />
            )}
        </div>
    )
}

export default MealPlanner;