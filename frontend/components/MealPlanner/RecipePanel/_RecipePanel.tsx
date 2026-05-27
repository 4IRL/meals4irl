import { Recipe, RecipeInstruction, InstructionSegment } from '../../../types/MealPlanTypes.ts';
import RecipePanelHeader from "./RecipePanelHeader.tsx";
import IngredientsList from "./IngredientsList.tsx";

interface RecipePanelProps {
    hidePanel: (useState: boolean) => void;
    changeMeal: () => void;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipe: Recipe;
}

const RecipePanel = ({ hidePanel, changeMeal, getRecipeKindColor, recipe }: RecipePanelProps) => {

    return (
        <div className="fixed inset-x-0 bottom-0 h-3/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 overflow-auto border-t border-gray-700 rounded-t-xl">
            <div className="p-6">
                {/* Recipe Panel Header */}
                <RecipePanelHeader
                    hidePanel={hidePanel}
                    changeMeal={changeMeal}
                    recipeTitle={recipe?.title}
                    recipeKindColor={recipe ? getRecipeKindColor(recipe) : ''}
                />

                {/* Recipe notes */}
                <p className="text-gray-300 mb-6">{recipe.notes}</p>

                {/* Ingredients */}
                <IngredientsList recipe={recipe} />

                {/* Instructions — placeholder text-only renderer until Step 7's
                    structured InstructionsListItem rewrite lands. RefSegments are
                    rendered as their qty+unit only; the full nested rendering
                    (with IngredientUnitConverter mounts) arrives in Step 7. */}
                <div>
                    <h3 className="text-lg font-medium mb-3 text-indigo-400">Instructions</h3>
                    <ol className="list-decimal pl-5 space-y-2">
                        {(recipe.instructions ?? []).map((recipeInstruction: RecipeInstruction) => (
                            <li
                                key={recipeInstruction.order}
                                className="text-gray-300">
                                {recipeInstruction.content.map((segment: InstructionSegment) =>
                                    segment.t === 'text'
                                        ? segment.v
                                        : `${segment.qty ?? ''}${segment.unit ?? ''}`
                                ).join('')}
                            </li>
                        ))}
                    </ol>
                </div>
            </div>
        </div>
    )
}

export default RecipePanel;