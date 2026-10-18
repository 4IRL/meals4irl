// Comma-separated qualifiers → the string[] shape IngredientCreate expects
// (and that getIngredientID's "(name, qualifiers)" matching joins back up).
export const parseQualifiers = (raw: string): string[] | undefined => {
    const qualifiers = raw
        .split(',')
        .map(qualifier => qualifier.trim())
        .filter(Boolean);
    return qualifiers.length > 0 ? qualifiers : undefined;
};
