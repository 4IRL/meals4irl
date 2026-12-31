import type { IngredientLineUnit } from '@/types/MealPlanTypes';
import type { DraftIngredientLine, DraftInstruction, RecipeDraft } from '@/types/RecipeDraftTypes';

// Builders for `POST /recipe/draft` responses: every key is present, as on the wire.

export const recipeDraft = (fields: Partial<RecipeDraft> = {}): RecipeDraft => ({
    title: null, notes: null, recipeKindId: null, recipeYield: null, times: null,
    sources: [], recipeIngredients: [], instructions: [], warnings: [],
    ...fields
});

export const draftLine = (fields: Partial<DraftIngredientLine> & { raw: string; name: string }): DraftIngredientLine => ({
    parsed: true, qty: null, qtyMax: null, qtyText: null, unit: null, unitRaw: null, alt: null, extraAmount: null,
    qualifiers: [], modifiers: null, ingredientId: null, offer: null, groupIndex: 0, groupTitle: null,
    ...fields
});

type StepPart = string | { line: number; qty?: number; unit?: IngredientLineUnit };

/** A step from its text and refs: `draftStep(['Add ', { line: 0 }])`. */
export const draftStep = (parts: StepPart[]): DraftInstruction => ({
    order: 0,
    groupIndex: 0,
    groupTitle: null,
    content: parts.map(part => typeof part === 'string'
        ? { t: 'text', v: part }
        : { t: 'ref', ingredientIndex: part.line, qty: part.qty ?? null, unit: part.unit ?? null })
});
