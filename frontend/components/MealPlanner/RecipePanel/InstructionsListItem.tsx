import { RecipeIngredient, RecipeInstruction, InstructionSegment } from '@/types/MealPlanTypes';
import IngredientUnitConverter from './IngredientUnitConverter';
import { storedAmount, type RecipeUnits } from './useRecipeUnits';

interface InstructionsLIProps {
    instruction: RecipeInstruction;
    ingredients: RecipeIngredient[];
    units: RecipeUnits;
}

function InstructionsLI({ instruction, ingredients, units }: InstructionsLIProps) {
    return (
        // Plain inline text: a flex container would drop the spaces at the ends of each segment.
        <div>
            {instruction.content.map((segment: InstructionSegment, index: number) => {
                if (segment.t === 'text') {
                    return <span key={`text-${index}`}>{segment.v}</span>;
                }
                const resolvedRi = ingredients.find(ingredient => ingredient.id === segment.ri_id);
                if (!resolvedRi) {
                    if (import.meta.env.DEV) {
                        console.warn(`[InstructionsListItem] missing RecipeIngredient ref: ri_id=${segment.ri_id}`);
                    }
                    return (
                        <span key={`missing-${segment.ri_id}-${index}`} className="text-red-500">
                            [missing ref {segment.ri_id}]
                        </span>
                    );
                }
                return (
                    <span key={`ref-${segment.ri_id}-${index}`}>
                        <IngredientUnitConverter recipeIngredient={resolvedRi} segment={segment} units={units} />
                        {storedAmount(resolvedRi, segment) && ' '}
                        {resolvedRi.ingredient.name}
                    </span>
                );
            })}
        </div>
    )
}

export default InstructionsLI;
