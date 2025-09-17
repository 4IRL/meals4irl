import { Recipe } from '../../../types/MealPlanTypes.ts';
import RecipePanelHeader from "./RecipePanelHeader.tsx";
import IngredientsList from "./IngredientsList.tsx";
// import InstructionsList from "./InstructionsList.tsx";

interface RecipePanelProps {
    recipe: Recipe;
    changeMeal: () => void;
    hidePanel: (useState: boolean) => void;
}

const RecipePanel = ({ recipe, changeMeal, hidePanel }: RecipePanelProps) => {

    return (
        <div className="fixed inset-x-0 bottom-0 h-3/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 overflow-auto border-t border-gray-700 rounded-t-xl">
            <div className="p-6">
                {/* Recipe Panel Header */}
                <RecipePanelHeader recipe={recipe} hidePanel={hidePanel} changeMeal={changeMeal} />

                {/* Recipe notes */}
                <p className="text-gray-300 mb-6">{recipe.notes}</p>

                {/* Ingredients */}
                <IngredientsList recipe={recipe} />

                {/* Instructions */}
                {/* <InstructionsList recipe={recipe} /> */}
                {/* TODO: Need a way to identify ingredients in recipe instructions to interject <IngredientUnitConverter/> components. Something to do with how it is stored in the DB */}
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