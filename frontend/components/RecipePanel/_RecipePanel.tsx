import { Edit, X } from "lucide-react";

import { Recipe } from '../../types/MealPlanTypes.ts';
import { mealTypeColors } from '../../assets/constants';
import IngredientsList from "./IngredientsList.tsx";


interface RecipePanelProps {
    recipe: Recipe;
    changeMeal: () => void;
    hidePanel: (useState: boolean) => void;
}

const RecipePanel = ({ recipe, changeMeal, hidePanel }: RecipePanelProps) => {
    

    return (
        <div className="fixed inset-x-0 bottom-0 h-3/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 overflow-auto border-t border-gray-700 rounded-t-xl">
            <div className="p-6">
                <div className="flex justify-between items-center mb-6">
                    <div className="flex items-center">
                        <div className={`w-6 h-6 rounded-md ${mealTypeColors[recipe.type]} mr-3`}></div>
                        <h2 className="text-xl font-bold">{recipe.title}</h2>
                    </div>
                    <div className="flex items-center">
                        <button
                            onClick={changeMeal}
                            className="p-2 mr-2 rounded-full hover:bg-gray-700 flex items-center"
                            title="Change meal"
                        >
                            <Edit size={20} />
                        </button>
                        <button
                            onClick={() => hidePanel(false)}
                            className="p-2 rounded-full hover:bg-gray-700"
                        >
                            <X size={24} />
                        </button>
                    </div>
                </div>

                {/* Recipe notes */}
                <p className="text-gray-300 mb-6">{recipe.notes}</p>

                {/* Ingredients */}
                <IngredientsList recipe={recipe} />

                {/* Instructions */}
                <div>
                    <h3 className="text-lg font-medium mb-3 text-indigo-400">Instructions</h3>
                    <ol className="list-decimal pl-5 space-y-2">
                        {recipe.recipeInstructions.map((instruction, index) => (
                            <li key={index} className="text-gray-300">{instruction}</li>
                        ))}
                    </ol>
                </div>
            </div>
        </div>
    )
}

export default RecipePanel;