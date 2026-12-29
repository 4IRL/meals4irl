import { LineEdit, mergeLatest, startLineEdit, toBase, toLineSave } from '@/lib/recipeLineEdit';
import type { Recipe, RecipeAsRead, RecipeUpdate } from '@/types/MealPlanTypes';

// The recipe edit modal's state: what was shown and what the user wants. A save sends the difference.

export interface RecipeFields {
    title: string;
    abbreviation: string;
    recipe_kind_id: number;
}

export interface RecipeEdit {
    // The recipe as last read; the open recipe until then.
    shown: Recipe;
    // The form's own texts, not yet trimmed.
    fields: RecipeFields;
    // Null until the recipe is read; the fields can be saved without them.
    lines: LineEdit | null;
    // Fields stored with a value the user has not seen, in words.
    notices: string[];
}

const fieldsOf = ({ title, abbreviation, recipe_kind_id }: Recipe): RecipeFields =>
    ({ title, abbreviation: abbreviation ?? '', recipe_kind_id });

export const startRecipeEdit = (recipe: Recipe): RecipeEdit =>
    ({ shown: recipe, fields: fieldsOf(recipe), lines: null, notices: [] });

const FIELDS = ['title', 'abbreviation', 'recipe_kind_id'] as const;
const valueOf = (fields: RecipeFields, field: keyof RecipeFields): string => String(fields[field]).trim();

const isFieldChanged = ({ shown, fields }: RecipeEdit, field: keyof RecipeFields): boolean =>
    valueOf(fields, field) !== valueOf(fieldsOf(shown), field);

/** The `PUT /recipe/{id}` body; null when the screen shows what is stored. */
export const toRecipeSave = (edit: RecipeEdit): RecipeUpdate | null => {
    const changed = FIELDS.filter(field => isFieldChanged(edit, field))
        .map(field => [field, field === 'recipe_kind_id' ? edit.fields[field] : valueOf(edit.fields, field)]);
    const lines = edit.lines && toLineSave(edit.lines);
    return changed.length > 0 || lines ? { ...Object.fromEntries(changed), ...lines } : null;
};

/** Whether what was last read holds something saving would replace that the user has not seen. */
export const hasNews = ({ lines, notices }: RecipeEdit): boolean =>
    notices.length > 0 || Boolean(lines?.lines.some(({ notice }) => notice));

const linesOf = (edits: RecipeEdit[]): LineEdit[] => edits.flatMap(({ lines }) => lines ?? []);

const FIELD_NAMES = { title: 'title', abbreviation: 'abbreviation', recipe_kind_id: 'kind' };

/**
 * Makes the recipe as it is stored now what was shown; the screen stays what is wanted. `sent` are the
 * saves that got no answer: what they changed stays as the screen says, also when put back since.
 */
export const readAgain = (edit: RecipeEdit, latest: Recipe, sent: RecipeEdit[], out = sent): RecipeEdit => {
    const now = fieldsOf(latest);
    const mine = FIELDS.filter(field => [edit, ...sent].some(save => isFieldChanged(save, field)));
    const kept = Object.fromEntries(mine.map(field => [field, edit.fields[field]]));
    const news = mine.filter(field =>
        [fieldsOf(edit.shown), edit.fields, ...out.filter(save => isFieldChanged(save, field)).map(({ fields }) => fields)]
            .every(known => valueOf(known, field) !== valueOf(now, field)));
    const stored = latest.recipeIngredients ?? [];
    return {
        shown: latest,
        fields: { ...now, ...kept },
        lines: edit.lines ? mergeLatest(edit.lines, stored, linesOf(sent), linesOf(out)) : startLineEdit(stored),
        notices: news.map(field => `The ${FIELD_NAMES[field]} was changed since you opened this recipe`
            + `${field === 'recipe_kind_id' ? '' : `, to “${now[field]}”`}.`)
    };
};


/** Whether `latest` holds all that a save without an answer sent. */
export const isFound = (sent: RecipeEdit, latest: Recipe): boolean => {
    const found = readAgain(sent, latest, [sent]);
    return !toRecipeSave(found) && !hasNews(found);
};

export const toAsRead = ({ shown }: RecipeEdit): RecipeAsRead => ({
    title: shown.title,
    abbreviation: shown.abbreviation ?? null,
    recipe_kind_id: shown.recipe_kind_id,
    recipeIngredients: (shown.recipeIngredients ?? []).map(toBase)
});
