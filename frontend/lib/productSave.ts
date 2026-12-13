import { ingredientsAPI } from '@/api/ingredientsAPI';
import { productsAPI } from '@/api/productsAPI';
import type { Ingredient, IngredientCreate, Product } from '@/types/MealPlanTypes';
import type { IngredientLink } from '@/hooks/useIngredientLink';

// The product save chain shared by the scan modal's "Edit product" and the
// pantry row's edit modal: resolve the ingredient link ([update | look up |
// create]), then one PUT /product/{id} with the store and ingredient. Every
// step records itself in a SaveProgress so a failure names the step in flight.

export interface ProductEditPayload {
    // null: "No ingredient".
    ingredient: IngredientLink | null;
    // null: "No store".
    store_id: number | null;
}

// Error text for messages and logs; a blank reason (e.g. an empty server
// detail) would otherwise leave "Could not …: ." with nothing after it.
export const errorReason = (err: unknown): string =>
    (err instanceof Error ? err.message : String(err)).trim() || 'Unknown error';

// End a message with a full stop so a follow-on sentence can be appended.
export const asSentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);

// Every save error names the step that failed ("Could not <step>: …") and
// says what an earlier step already wrote, so a failure after the ingredient
// write doesn't read as "nothing was saved". Each step overwrites failedStep
// before its first await.
export type SaveProgress = { failedStep: string; savedNote: string | null };

export const withSavedNote = (progress: SaveProgress, message: string): string =>
    progress.savedNote ? `${message} ${progress.savedNote}` : message;

// Record that a step's write landed, after any earlier step's note.
export const addSavedNote = (progress: SaveProgress, note: string): void => {
    progress.savedNote = progress.savedNote ? `${progress.savedNote} ${note}` : note;
};

export type IngredientResolveDeps = {
    checkDBForIngredient: (ingredient: IngredientCreate) => Promise<number>;
    onIngredientSaved?: (ingredient: Ingredient) => void;
    onIngredientCreated?: (ingredient: Ingredient) => void;
};

// Resolve an ingredient link to an id: an existing ingredient (saving any
// density/unit edits first), or a new one, reused when it already exists by
// (name, qualifiers). A null link ("No ingredient") resolves to null without
// any call. Records the step in flight and what it already wrote in `progress`.
export const resolveIngredientLink = async (
    link: IngredientLink | null,
    progress: SaveProgress,
    deps: IngredientResolveDeps
): Promise<number | null> => {
    if (link === null) return null;
    if (link.kind === 'existing') {
        // Save edited density/units before the product write; if this
        // fails, the product is untouched and the user can retry.
        if (link.update) {
            progress.failedStep = 'Could not update ingredient';
            const updatedIngredient = await ingredientsAPI.updateIngredient(link.id, link.update);
            addSavedNote(progress, 'Ingredient changes were saved.');
            deps.onIngredientSaved?.(updatedIngredient);
        }
        return link.id;
    }
    progress.failedStep = 'Could not look up ingredient';
    const existingId = await deps.checkDBForIngredient(link.ingredient);
    if (existingId) return existingId;
    progress.failedStep = 'Could not create ingredient';
    const createdIngredient = await ingredientsAPI.createIngredient(link.ingredient);
    // A retry finds this ingredient by (name, qualifiers) and reuses it,
    // so say it exists rather than implying a redo.
    addSavedNote(progress, 'Ingredient was created.');
    deps.onIngredientCreated?.(createdIngredient);
    return createdIngredient.id;
};

// Resolve the ingredient link, then one PUT with the store and ingredient
// (explicit nulls clear them). A store change also resets storeOrder, a
// position within the old store.
export const saveProductLinks = async (
    product: Product,
    payload: ProductEditPayload,
    progress: SaveProgress,
    deps: IngredientResolveDeps
): Promise<Product> => {
    const ingredientId = await resolveIngredientLink(payload.ingredient, progress, deps);
    progress.failedStep = 'Could not update product';
    // The frontend type allows store_id to be absent.
    const storeChanged = payload.store_id !== (product.store_id ?? null);
    return productsAPI.updateProduct(product.id, {
        ingredient_id: ingredientId,
        store_id: payload.store_id,
        ...(storeChanged && { storeOrder: null })
    });
};

// Whether saving `payload` would change the product: a different store or
// ingredient, a new ingredient, or edits to the existing ingredient.
export const productEditChanged = (product: Product, payload: ProductEditPayload): boolean => {
    const link = payload.ingredient;
    const linkChanged =
        link === null
            ? product.ingredient_id != null
            : link.kind === 'new' || link.update !== undefined || link.id !== (product.ingredient_id ?? null);
    return payload.store_id !== (product.store_id ?? null) || linkChanged;
};
