import IngredientPicker from '@/components/MealPlanner/RecipeLine/IngredientPicker';
import { secondaryButtonClasses } from '@/components/shared/buttonStyles';
import { dropQualifier, pickIngredient, ReviewLine } from '@/lib/recipeDraft';
import type { Ingredient } from '@/types/MealPlanTypes';

import type { UpdateReview } from './_ImportRecipe';

type IngredientMatcherProps = {
    line: ReviewLine;
    catalog: Ingredient[];
    update: UpdateReview;
    autoFocus: boolean;
};

// Matches an unmatched line to the catalog: trim its qualifiers, pick an existing ingredient, or
// plan a new one (created only when the recipe is saved).
const IngredientMatcher = ({ line, catalog, update, autoFocus }: IngredientMatcherProps) => (
    <div className="flex flex-col gap-3">
        {line.qualifiers.length > 0 && (
            <div>
                <p className="text-sm text-gray-300 mb-1">
                    Take out brands and sizes that are not part of the ingredient:
                </p>
                <ul className="flex flex-col gap-2">
                    {line.qualifiers.map((qualifier, index) => (
                        <li key={`${index}-${qualifier}`} className="flex flex-wrap items-center gap-2">
                            <span className="font-medium min-w-0">{qualifier}</span>
                            <button
                                type="button"
                                aria-label={`Move ${qualifier} to the prep note`}
                                className={secondaryButtonClasses}
                                onClick={() => update(state => dropQualifier(state, line.key, index, true, catalog))}
                            >
                                To prep note
                            </button>
                            <button
                                type="button"
                                aria-label={`Remove ${qualifier}`}
                                className={secondaryButtonClasses}
                                onClick={() => update(state => dropQualifier(state, line.key, index, false, catalog))}
                            >
                                Remove
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        )}
        <IngredientPicker
            catalog={catalog}
            autoFocus={autoFocus}
            suggested={{ name: line.draft.name, qualifiers: line.qualifiers }}
            onPick={ingredient => update(state => pickIngredient(state, line.key, ingredient))}
        />
    </div>
);

export default IngredientMatcher;
