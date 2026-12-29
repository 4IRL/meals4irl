import { Recipe, RecipeInstruction } from '@/types/MealPlanTypes';
import InstructionsLI from './InstructionsListItem';
import type { RecipeUnits } from './useRecipeUnits';

interface InstructionsListProps {
    recipe: Recipe;
    units: RecipeUnits;
}

function InstructionsList({ recipe, units }: InstructionsListProps) {
    return (
        <div className="mb-6">
            <h3 className="text-lg font-medium mb-3 text-indigo-400">
                Instructions
            </h3>
            <ul className="list-disc pl-5 space-y-1">
                {(recipe.instructions ?? []).map((instruction: RecipeInstruction) => (
                    <li
                        key={instruction.order}
                        className="text-gray-300"
                    >
                        <InstructionsLI
                            instruction={instruction}
                            ingredients={recipe.recipeIngredients ?? []}
                            units={units}
                        />
                    </li>
                ))}
            </ul>
        </div>
    )
}

export default InstructionsList;
