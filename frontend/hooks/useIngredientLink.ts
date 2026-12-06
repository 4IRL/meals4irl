import { useMemo, useState } from 'react';

import { Ingredient, IngredientCreate, IngredientUpdate } from '@/types/MealPlanTypes';
import {
    emptyIngredientForm,
    emptyIngredientValuesForm,
    findMatchingIngredient,
    IngredientFormData,
    ingredientValuesUpdate,
    IngredientValuesForm,
    isValidDensity,
    parseDensity,
    toIngredientCreate,
    toIngredientValuesForm
} from '@/lib/ingredients';

// State and validation for the ingredient-link section of the product forms
// (pick an existing Ingredient, optionally editing its density/units, create
// one with its full fields, or choose "No ingredient" for non-food items).
// IngredientLinkFields renders it.

// Ingredient select value for creating a new ingredient inline.
export const NEW_INGREDIENT = 'new';

export const NEW_INGREDIENT_LABEL = '+ New ingredient';

// Ingredient select value for saving the product without an ingredient.
export const NO_INGREDIENT = 'none';

export const NO_INGREDIENT_LABEL = 'No ingredient';

const isSentinel = (choice: string): boolean => choice === NEW_INGREDIENT || choice === NO_INGREDIENT;

// `update` carries only the density/unit fields the user changed on an
// existing ingredient; absent when nothing changed.
export type IngredientLink =
    | { kind: 'existing'; id: number; update?: IngredientUpdate }
    | { kind: 'new'; ingredient: IngredientCreate };

export const DENSITY_ERROR = 'Ingredient density must be greater than 0.';
export const DENSITY_UNPARSEABLE_ERROR = 'Ingredient density must be a number.';
// Shown under the density input itself; DENSITY_UNPARSEABLE_ERROR is the
// matching submit-time form error.
export const DENSITY_UNPARSEABLE_HINT = 'Density must be a number.';

export const ingredientOptionLabel = (ingredient: Ingredient): string =>
    ingredient.qualifiers?.length
        ? `${ingredient.name} (${ingredient.qualifiers.join(', ')})`
        : ingredient.name;

export type IngredientLinkFieldsProps = {
    ingredientChoice: string;
    ingredientOptions: string[];
    choiceLabel: (choice: string) => string;
    filterIngredientOptions: (options: string[], state: { inputValue: string }) => string[];
    selectIngredient: (choice: string) => void;
    selectedIngredient: Ingredient | undefined;
    existingEdits: IngredientValuesForm;
    setExistingEdits: React.Dispatch<React.SetStateAction<IngredientValuesForm>>;
    newIngredient: IngredientFormData;
    setNewIngredient: React.Dispatch<React.SetStateAction<IngredientFormData>>;
    updateNewIngredient: <Field extends keyof IngredientFormData>(
        field: Field,
        value: IngredientFormData[Field]
    ) => void;
    matchingIngredient: Ingredient | undefined;
    editMatchingIngredient: (match: Ingredient) => void;
    densityUnparseable: boolean;
    setDensityUnparseable: React.Dispatch<React.SetStateAction<boolean>>;
};

// `initialChoice` (a stringified ingredient id) is read on mount only: mount
// the hook once `ingredients` holds that id, or the fallback below resets the
// choice to "+ New ingredient" and existingEdits stays empty.
export const useIngredientLink = (ingredients: Ingredient[], initialChoice: string = NEW_INGREDIENT) => {
    // "+ New ingredient" and "No ingredient" are always present (even with no ingredients loaded).
    const [ingredientChoice, setIngredientChoice] = useState<string>(initialChoice);
    const [newIngredient, setNewIngredient] = useState<IngredientFormData>(emptyIngredientForm);
    // Edits to the picked existing ingredient's density/units, seeded from the
    // initial ingredient when the form opens on one.
    const [existingEdits, setExistingEdits] = useState<IngredientValuesForm>(() => {
        const initialIngredient = ingredients.find(ingredient => String(ingredient.id) === initialChoice);
        return initialIngredient ? toIngredientValuesForm(initialIngredient) : emptyIngredientValuesForm;
    });
    // The visible density input holds text that is not a number.
    const [densityUnparseable, setDensityUnparseable] = useState<boolean>(false);

    const updateNewIngredient = <Field extends keyof IngredientFormData>(
        field: Field,
        value: IngredientFormData[Field]
    ): void => setNewIngredient(previous => ({ ...previous, [field]: value }));

    // Combobox options are ingredientChoice values (stringified ingredient ids,
    // NEW_INGREDIENT or NO_INGREDIENT): the two sentinels pinned first, then
    // ids sorted by their display label.
    const { labelsById, ingredientOptions } = useMemo(() => {
        const labels = new Map(
            ingredients.map(ingredient => [String(ingredient.id), ingredientOptionLabel(ingredient)])
        );
        const options = [
            NEW_INGREDIENT,
            NO_INGREDIENT,
            ...[...labels.keys()].sort((first, second) =>
                (labels.get(first) ?? '').localeCompare(labels.get(second) ?? '')
            )
        ];
        return { labelsById: labels, ingredientOptions: options };
    }, [ingredients]);
    // The picked ingredient left `ingredients` (the parent replaced the list):
    // fall back to "+ New ingredient" during render (React's adjust-state-on-
    // prop-change pattern, no effect) rather than leave the combobox holding a
    // value outside its options. Its density input unmounts with it, so any
    // unparseable flag goes too; existingEdits is reseeded on the next pick.
    if (!isSentinel(ingredientChoice) && !labelsById.has(ingredientChoice)) {
        setIngredientChoice(NEW_INGREDIENT);
        setDensityUnparseable(false);
    }
    const choiceLabel = (choice: string): string => {
        if (choice === NEW_INGREDIENT) return NEW_INGREDIENT_LABEL;
        if (choice === NO_INGREDIENT) return NO_INGREDIENT_LABEL;
        return labelsById.get(choice) ?? '';
    };
    // Substring match on the label; "+ New ingredient" and "No ingredient"
    // always stay available.
    const filterIngredientOptions = (
        options: string[],
        { inputValue }: { inputValue: string }
    ): string[] => {
        const search = inputValue.trim().toLowerCase();
        return options.filter(
            option => isSentinel(option) || choiceLabel(option).toLowerCase().includes(search)
        );
    };

    const findIngredientById = (choice: string): Ingredient | undefined =>
        ingredients.find(ingredient => String(ingredient.id) === choice);
    const selectedIngredient = isSentinel(ingredientChoice) ? undefined : findIngredientById(ingredientChoice);
    // A "new" ingredient whose (name, qualifiers) already exists would be
    // linked to that ingredient on save, so warn and offer to edit it instead.
    const matchingIngredient =
        ingredientChoice === NEW_INGREDIENT && newIngredient.name.trim()
            ? findMatchingIngredient(
                  ingredients,
                  toIngredientCreate({ ...newIngredient, name: newIngredient.name.trim() })
              )
            : undefined;

    // Switching ingredients remounts the density input (its fields are keyed), so
    // any unparseable text it held is gone.
    const selectIngredient = (choice: string) => {
        setIngredientChoice(choice);
        setDensityUnparseable(false);
        const picked = findIngredientById(choice);
        if (picked) setExistingEdits(toIngredientValuesForm(picked));
    };

    // Switch to the matching ingredient, carrying over any density/units the
    // user already typed as edits to it.
    const editMatchingIngredient = (match: Ingredient) => {
        const stored = toIngredientValuesForm(match);
        setIngredientChoice(String(match.id));
        setDensityUnparseable(false);
        setExistingEdits({
            density: newIngredient.density.trim() === '' ? stored.density : newIngredient.density,
            massUnit: newIngredient.massUnit ?? stored.massUnit,
            volumeUnit: newIngredient.volumeUnit ?? stored.volumeUnit
        });
    };

    // Validates the section and builds the link to save (null for "No
    // ingredient"), or returns the form error to show. Unparseable density text
    // is checked first, so it can never save as a cleared density.
    const buildLink = (): { link: IngredientLink | null } | { error: string } => {
        if (densityUnparseable) return { error: DENSITY_UNPARSEABLE_ERROR };
        if (ingredientChoice === NO_INGREDIENT) return { link: null };
        if (selectedIngredient) {
            if (!isValidDensity(parseDensity(existingEdits.density))) return { error: DENSITY_ERROR };
            const update = ingredientValuesUpdate(selectedIngredient, existingEdits);
            return {
                link: {
                    kind: 'existing',
                    id: selectedIngredient.id,
                    ...(Object.keys(update).length > 0 && { update })
                }
            };
        }
        if (!newIngredient.name.trim()) {
            return { error: 'Enter an ingredient name, or choose "No ingredient".' };
        }
        const ingredient = toIngredientCreate({ ...newIngredient, name: newIngredient.name.trim() });
        if (!isValidDensity(ingredient.density)) return { error: DENSITY_ERROR };
        return { link: { kind: 'new', ingredient } };
    };

    const fieldsProps: IngredientLinkFieldsProps = {
        ingredientChoice,
        ingredientOptions,
        choiceLabel,
        filterIngredientOptions,
        selectIngredient,
        selectedIngredient,
        existingEdits,
        setExistingEdits,
        newIngredient,
        setNewIngredient,
        updateNewIngredient,
        matchingIngredient,
        editMatchingIngredient,
        densityUnparseable,
        setDensityUnparseable
    };

    return { fieldsProps, buildLink };
};
