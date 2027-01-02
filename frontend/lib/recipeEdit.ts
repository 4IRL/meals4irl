import { editedLineName, isEdited, LineEdit, mergeLatest, savedLines, startLineEdit, toBase, toLineSave } from '@/lib/recipeLineEdit';
import { EditStep, followLines, mentionsOf, startSteps, stepsKey, storedStepsKey, toStepSave } from '@/lib/recipeStepEdit';
import type { Recipe, RecipeAsRead, RecipeStepBase, RecipeUpdate } from '@/types/MealPlanTypes';

// The recipe edit modal's state: what was shown and what the user wants. A save sends the difference.
// The steps (F39) are one value, as the title is: kept, sent and compared as a whole list.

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
    // With the lines: null until then. Each mentions lines by their key.
    steps: EditStep[] | null;
    // Fields stored with a value the user has not seen, in words.
    notices: string[];
}

const fieldsOf = ({ title, abbreviation, recipe_kind_id }: Recipe): RecipeFields =>
    ({ title, abbreviation: abbreviation ?? '', recipe_kind_id });

export const startRecipeEdit = (recipe: Recipe): RecipeEdit =>
    ({ shown: recipe, fields: fieldsOf(recipe), lines: null, steps: null, notices: [] });

const FIELDS = ['title', 'abbreviation', 'recipe_kind_id'] as const;
const valueOf = (fields: RecipeFields, field: keyof RecipeFields): string => String(fields[field]).trim();

const isFieldChanged = ({ shown, fields }: RecipeEdit, field: keyof RecipeFields): boolean =>
    valueOf(fields, field) !== valueOf(fieldsOf(shown), field);

/** What a line is stored as, for a mention of it; a word of its own while it is not. */
const storedAs = ({ lines }: RecipeEdit) => (key: number): number | string =>
    lines?.lines.find(line => line.key === key)?.stored?.id ?? `new ${key}`;

const isStepsChanged = (edit: RecipeEdit): boolean =>
    edit.steps !== null && stepsKey(edit.steps, storedAs(edit)) !== storedStepsKey(edit.shown.instructions);

/** The screen shows something else than what is stored. */
export const isRecipeChanged = (edit: RecipeEdit): boolean =>
    FIELDS.some(field => isFieldChanged(edit, field)) || (edit.lines !== null && isEdited(edit.lines)) || isStepsChanged(edit);

/** The steps to check before saving: none when they are not sent. */
export const stepsToSave = (edit: RecipeEdit): EditStep[] => (edit.steps && isStepsChanged(edit) ? edit.steps : []);

/** `saved`, the answer to a save of `sent`, still has the steps as shown: a backend from before F39 skips them. */
export const isWithoutSteps = (sent: RecipeEdit, saved: Recipe): boolean =>
    isStepsChanged(sent) && storedStepsKey(saved.instructions) === storedStepsKey(sent.shown.instructions);

/** The edit with other lines. A step that mentions one that is gone keeps its words. */
export const withLines = (edit: RecipeEdit, lines: LineEdit | null): RecipeEdit => ({
    ...edit,
    lines,
    steps: edit.steps && edit.lines && lines ? followLines(edit.steps, edit.lines.lines, lines.lines) : edit.steps
});

const contentsOf = ({ instructions = [] }: Recipe): RecipeStepBase[] => instructions.map(({ content }) => ({ content }));

/** The `PUT /recipe/{id}` body; null when the screen shows what is stored. */
export const toRecipeSave = (edit: RecipeEdit): RecipeUpdate | null => {
    const changed = FIELDS.filter(field => isFieldChanged(edit, field))
        .map(field => [field, field === 'recipe_kind_id' ? edit.fields[field] : valueOf(edit.fields, field)]);
    const steps = isStepsChanged(edit) && edit.lines && edit.steps
        ? { instructions: toStepSave(edit.steps, edit.lines.lines, edit.shown.instructions), instructionsBase: contentsOf(edit.shown) }
        : null;
    const lines = edit.lines && toLineSave(edit.lines, steps !== null);
    return changed.length > 0 || lines ? { ...Object.fromEntries(changed), ...lines, ...steps } : null;
};

/** Whether what was last read holds something saving would replace that the user has not seen. */
export const hasNews = ({ lines, notices }: RecipeEdit): boolean =>
    notices.length > 0 || Boolean(lines?.lines.some(({ notice }) => notice));

const linesOf = (edits: RecipeEdit[]): LineEdit[] => edits.flatMap(({ lines }) => lines ?? []);

export const STEPS_NOTICE = 'The steps were changed since you opened this recipe.';

/** Takes the steps as they are stored, in place of those on screen. */
export const takeStoredSteps = (edit: RecipeEdit): RecipeEdit => ({
    ...edit,
    steps: startSteps(edit.shown.instructions ?? [], edit.shown.recipeIngredients ?? [], edit.lines?.lines ?? []),
    notices: edit.notices.filter(notice => notice !== STEPS_NOTICE)
});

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
    const lines = edit.lines ? mergeLatest(edit.lines, stored, linesOf(sent), linesOf(out)) : startLineEdit(stored);
    const next = withLines({ ...edit, shown: latest, fields: { ...now, ...kept } }, lines);
    const read = { ...next, notices: news.map(field => `The ${FIELD_NAMES[field]} was changed since you opened this recipe`
        + `${field === 'recipe_kind_id' ? '' : `, to “${now[field]}”`}.`) };
    if (!edit.steps || ![edit, ...sent].some(isStepsChanged)) {
        read.steps = startSteps(latest.instructions ?? [], stored, lines.lines);
    } else if (edit.lines) {
        // Mentions that `withLines` has just made plain words, as their line was removed elsewhere.
        const gone = edit.lines.lines.filter(({ key }) => !lines.lines.some(line => line.key === key)
            && edit.steps?.some(step => mentionsOf(step).some(mention => mention.line === key)));
        if (gone.length > 0) {
            read.notices.push(`${gone.map(editedLineName).join(' and ')} ${gone.length === 1 ? 'was' : 'were'} removed from the recipe since `
                + 'you opened it; your steps name it as plain words.');
        }
    }
    // By now a new line can have an id, also one that is gone from the screen again.
    const saved = edit.lines ? savedLines(edit.lines, stored, linesOf(sent)) : null;
    const keyOf = (save: RecipeEdit) => stepsKey(save.steps ?? [], key => {
        const id = [next, save].map(state => storedAs(state)(key)).find(found => typeof found === 'number');
        return id ?? saved?.get(key)?.id ?? `new ${key}`;
    });
    const known = [storedStepsKey(edit.shown.instructions), ...[edit, ...out.filter(isStepsChanged)].map(keyOf)];
    if (isStepsChanged(read) && !known.includes(storedStepsKey(latest.instructions))) read.notices.push(STEPS_NOTICE);
    return read;
};


/** Whether `latest` holds all that a save without an answer sent. */
export const isFound = (sent: RecipeEdit, latest: Recipe): boolean => {
    const found = readAgain(sent, latest, [sent]);
    return !isRecipeChanged(found) && !hasNews(found);
};

export const toAsRead = ({ shown }: RecipeEdit): RecipeAsRead => ({
    title: shown.title,
    abbreviation: shown.abbreviation ?? null,
    recipe_kind_id: shown.recipe_kind_id,
    recipeIngredients: (shown.recipeIngredients ?? []).map(toBase),
    instructions: contentsOf(shown)
});
