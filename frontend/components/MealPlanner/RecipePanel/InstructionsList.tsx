import { RecipeIngredient } from '../../../types/MealPlanTypes.ts';
import InstructionsLI from './InstructionsListItem.tsx';

function InstructionsList({ recipe }) {
    return (
        <div className="mb-6">
            <h3 className="text-lg font-medium mb-3 text-indigo-400">
                Instructions
            </h3>
            <ul className="list-disc pl-5 space-y-1">
                {recipe.recipeIngredients.map((recipeIngredient: RecipeIngredient, index: number) => (
                    <li
                        key={index}
                        className="text-gray-300"
                    >
                        <InstructionsLI ingredient={recipeIngredient} index={index} />
                    </li>
                ))}
            </ul>
        </div>
    )
}

export default InstructionsList;