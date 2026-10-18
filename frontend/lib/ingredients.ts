import { IngredientCreate } from '@/types/MealPlanTypes';

// Comma-separated qualifiers → the string[] shape IngredientCreate expects
// (and that getIngredientID's "(name, qualifiers)" matching joins back up).
export const parseQualifiers = (raw: string): string[] | undefined => {
    const qualifiers = raw
        .split(',')
        .map(qualifier => qualifier.trim())
        .filter(Boolean);
    return qualifiers.length > 0 ? qualifiers : undefined;
};

// Raw text state for an ingredient form (qualifiers as a comma-separated list,
// density as the number input's string), converted to an IngredientCreate only
// on submit. Shared by the Add New Ingredient modal and the scan create form.
export type IngredientFormData = {
    name: string;
    qualifiers: string;
    density: string;
    massUnit?: string;
    volumeUnit?: string;
};

export const emptyIngredientForm: IngredientFormData = {
    name: '',
    qualifiers: '',
    density: '',
    massUnit: undefined,
    volumeUnit: undefined
};

export const toIngredientCreate = (form: IngredientFormData): IngredientCreate => ({
    name: form.name,
    qualifiers: parseQualifiers(form.qualifiers),
    density: form.density.trim() === '' ? undefined : Number(form.density),
    massUnit: form.massUnit,
    volumeUnit: form.volumeUnit
});
