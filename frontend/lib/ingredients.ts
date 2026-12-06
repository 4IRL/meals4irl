import {
    Ingredient,
    IngredientCreate,
    IngredientMassUnit,
    IngredientUpdate,
    IngredientVolumeUnit
} from '@/types/MealPlanTypes';

// Comma-separated qualifiers → the string[] shape IngredientCreate expects
// (and that findMatchingIngredient's "(name, qualifiers)" matching joins back up).
export const parseQualifiers = (raw: string): string[] | undefined => {
    const qualifiers = raw
        .split(',')
        .map(qualifier => qualifier.trim())
        .filter(Boolean);
    return qualifiers.length > 0 ? qualifiers : undefined;
};

// Raw text state for an ingredient form (qualifiers as a comma-separated list,
// density as the number input's string), converted to an IngredientCreate only
// on submit. Used by the product create form's new-ingredient fields.
export type IngredientFormData = {
    name: string;
    qualifiers: string;
    density: string;
    massUnit?: IngredientMassUnit;
    volumeUnit?: IngredientVolumeUnit;
};

export const emptyIngredientForm: IngredientFormData = {
    name: '',
    qualifiers: '',
    density: ''
};

// The density input's raw text → a number; blank means unset (undefined).
// Non-numeric text yields NaN, which isValidDensity rejects.
export const parseDensity = (raw: string): number | undefined =>
    raw.trim() === '' ? undefined : Number(raw);

export const toIngredientCreate = (form: IngredientFormData): IngredientCreate => ({
    name: form.name,
    qualifiers: parseQualifiers(form.qualifiers),
    density: parseDensity(form.density),
    massUnit: form.massUnit,
    volumeUnit: form.volumeUnit
});

export const ingredientOptionLabel = (ingredient: Ingredient): string =>
    ingredient.qualifiers?.length
        ? `${ingredient.name} (${ingredient.qualifiers.join(', ')})`
        : ingredient.name;

// An ingredient's de facto identity is (name, qualifiers), matched exactly.
const ingredientKey = (ingredient: IngredientCreate): string =>
    `${ingredient.name}, ${ingredient.qualifiers?.join(', ') ?? ''}`;

export const findMatchingIngredient = (
    ingredients: Ingredient[],
    candidate: IngredientCreate
): Ingredient | undefined =>
    ingredients.find(ingredient => ingredientKey(ingredient) === ingredientKey(candidate));

// Density is optional, but a given one must be a positive number.
export const isValidDensity = (density: number | undefined): boolean =>
    density === undefined || (Number.isFinite(density) && density > 0);

// The editable density/unit fields of an existing ingredient.
export type IngredientValuesForm = Pick<IngredientFormData, 'density' | 'massUnit' | 'volumeUnit'>;

export const emptyIngredientValuesForm: IngredientValuesForm = { density: '' };

// The API returns null for unset fields, so normalize with `??`.
export const toIngredientValuesForm = (ingredient: Ingredient): IngredientValuesForm => ({
    density: ingredient.density == null ? '' : String(ingredient.density),
    massUnit: ingredient.massUnit ?? undefined,
    volumeUnit: ingredient.volumeUnit ?? undefined
});

// Only the fields that differ from the stored ingredient; a cleared field is sent as null.
export const ingredientValuesUpdate = (
    original: Ingredient,
    edits: IngredientValuesForm
): IngredientUpdate => {
    const update: IngredientUpdate = {};
    const density = parseDensity(edits.density) ?? null;
    if (density !== (original.density ?? null)) update.density = density;
    const massUnit = edits.massUnit ?? null;
    if (massUnit !== (original.massUnit ?? null)) update.massUnit = massUnit;
    const volumeUnit = edits.volumeUnit ?? null;
    if (volumeUnit !== (original.volumeUnit ?? null)) update.volumeUnit = volumeUnit;
    return update;
};
