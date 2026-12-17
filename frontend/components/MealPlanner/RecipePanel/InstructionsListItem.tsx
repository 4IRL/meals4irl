import { RecipeIngredient, RecipeInstruction, InstructionSegment } from '@/types/MealPlanTypes';
import IngredientUnitConverter from './IngredientUnitConverter';

interface InstructionsLIProps {
    instruction: RecipeInstruction;
    ingredients: RecipeIngredient[];
}

function InstructionsLI({ instruction, ingredients }: InstructionsLIProps) {
    return (
        <div className='flex flex-wrap items-center'>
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
                    <IngredientUnitConverter
                        recipeIngredient={resolvedRi}
                        qtyOverride={segment.qty}
                        unitOverride={segment.unit}
                        key={`ref-${segment.ri_id}-${index}`}
                    />
                );
            })}
        </div>
    )
}

export default InstructionsLI;
