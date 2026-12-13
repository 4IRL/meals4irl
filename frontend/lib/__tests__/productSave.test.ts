import { vi, describe, it, expect, beforeEach } from 'vitest';

import {
    addSavedNote,
    asSentence,
    errorReason,
    productEditChanged,
    resolveIngredientLink,
    saveProductLinks,
    withSavedNote,
    type SaveProgress
} from '@/lib/productSave';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { productsAPI } from '@/api/productsAPI';
import { Ingredient, Product } from '@/types/MealPlanTypes';

vi.mock('@/api/ingredientsAPI', () => ({
    ingredientsAPI: {
        createIngredient: vi.fn(),
        updateIngredient: vi.fn()
    }
}));

vi.mock('@/api/productsAPI', () => ({
    productsAPI: {
        updateProduct: vi.fn()
    }
}));

const mockedIngredients = vi.mocked(ingredientsAPI);
const mockedProducts = vi.mocked(productsAPI);

const marinara: Ingredient = { id: 7, name: 'marinara', qualifiers: ['pasta'] };

const sauceProduct: Product = {
    id: 1,
    name: 'Ragu Sauce',
    containerSize: 24,
    containerUnit: 'fl oz',
    ingredient_id: 7
};

const freshProgress = (): SaveProgress => ({ failedStep: 'initial', savedNote: null });

beforeEach(() => {
    mockedIngredients.createIngredient.mockReset();
    mockedIngredients.updateIngredient.mockReset();
    mockedProducts.updateProduct.mockReset();
});

describe('errorReason', () => {
    it('falls back to "Unknown error" for a blank message', () => {
        expect(errorReason(new Error('  '))).toBe('Unknown error');
    });

    it('uses an Error message, or the stringified value otherwise', () => {
        expect(errorReason(new Error('boom'))).toBe('boom');
        expect(errorReason('plain')).toBe('plain');
    });
});

describe('asSentence', () => {
    it('adds a full stop when the text has no end punctuation', () => {
        expect(asSentence('x')).toBe('x.');
    });

    it('keeps existing end punctuation', () => {
        expect(asSentence('x!')).toBe('x!');
    });
});

describe('addSavedNote', () => {
    it('sets the note when none is recorded yet', () => {
        const progress = freshProgress();
        addSavedNote(progress, 'Stock changes were saved.');
        expect(progress.savedNote).toBe('Stock changes were saved.');
    });

    it('appends with a space when a note is already recorded', () => {
        const progress: SaveProgress = { failedStep: 's', savedNote: 'Stock changes were saved.' };
        addSavedNote(progress, 'Ingredient was created.');
        expect(progress.savedNote).toBe('Stock changes were saved. Ingredient was created.');
    });
});

describe('withSavedNote', () => {
    it('returns the message alone when nothing was saved', () => {
        expect(withSavedNote({ failedStep: 's', savedNote: null }, 'm')).toBe('m');
    });

    it('appends the saved note after the message', () => {
        expect(withSavedNote({ failedStep: 's', savedNote: 'n.' }, 'm')).toBe('m n.');
    });
});

describe('resolveIngredientLink', () => {
    it('resolves a null link to null without any call', async () => {
        const checkDBForIngredient = vi.fn();
        const progress = freshProgress();

        await expect(resolveIngredientLink(null, progress, { checkDBForIngredient })).resolves.toBeNull();
        expect(checkDBForIngredient).not.toHaveBeenCalled();
        expect(mockedIngredients.createIngredient).not.toHaveBeenCalled();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
        expect(progress).toEqual(freshProgress());
    });

    it('returns an existing id without any call when there is no update', async () => {
        const checkDBForIngredient = vi.fn();
        const progress = freshProgress();

        await expect(
            resolveIngredientLink({ kind: 'existing', id: 7 }, progress, { checkDBForIngredient })
        ).resolves.toBe(7);
        expect(checkDBForIngredient).not.toHaveBeenCalled();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
        expect(progress.savedNote).toBeNull();
    });

    it('saves an existing ingredient update, notes it and reports the saved ingredient', async () => {
        const updated: Ingredient = { ...marinara, density: 2 };
        mockedIngredients.updateIngredient.mockResolvedValueOnce(updated);
        const onIngredientSaved = vi.fn();
        const onIngredientCreated = vi.fn();
        const progress = freshProgress();

        await expect(
            resolveIngredientLink({ kind: 'existing', id: 7, update: { density: 2 } }, progress, {
                checkDBForIngredient: vi.fn(),
                onIngredientSaved,
                onIngredientCreated
            })
        ).resolves.toBe(7);
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledWith(7, { density: 2 });
        expect(progress.savedNote).toBe('Ingredient changes were saved.');
        expect(onIngredientSaved).toHaveBeenCalledWith(updated);
        expect(onIngredientCreated).not.toHaveBeenCalled();
    });

    it('reuses an existing ingredient that checkDBForIngredient finds, without creating one', async () => {
        const checkDBForIngredient = vi.fn().mockResolvedValue(12);
        const progress = freshProgress();

        await expect(
            resolveIngredientLink({ kind: 'new', ingredient: { name: 'tomato sauce' } }, progress, {
                checkDBForIngredient
            })
        ).resolves.toBe(12);
        expect(checkDBForIngredient).toHaveBeenCalledWith({ name: 'tomato sauce' });
        expect(mockedIngredients.createIngredient).not.toHaveBeenCalled();
        expect(progress.savedNote).toBeNull();
    });

    it('creates a new ingredient on a miss, notes it and reports the created ingredient', async () => {
        const created: Ingredient = { id: 20, name: 'tomato sauce' };
        mockedIngredients.createIngredient.mockResolvedValueOnce(created);
        const checkDBForIngredient = vi.fn().mockResolvedValue(0);
        const onIngredientCreated = vi.fn();
        const progress = freshProgress();

        await expect(
            resolveIngredientLink({ kind: 'new', ingredient: { name: 'tomato sauce' } }, progress, {
                checkDBForIngredient,
                onIngredientCreated
            })
        ).resolves.toBe(20);
        expect(mockedIngredients.createIngredient).toHaveBeenCalledWith({ name: 'tomato sauce' });
        expect(progress.savedNote).toBe('Ingredient was created.');
        expect(onIngredientCreated).toHaveBeenCalledWith(created);
    });

    it('names the update step when updateIngredient rejects', async () => {
        mockedIngredients.updateIngredient.mockRejectedValueOnce(new Error('boom'));
        const progress = freshProgress();

        await expect(
            resolveIngredientLink({ kind: 'existing', id: 7, update: { density: 2 } }, progress, {
                checkDBForIngredient: vi.fn()
            })
        ).rejects.toThrow('boom');
        expect(progress.failedStep).toBe('Could not update ingredient');
        expect(progress.savedNote).toBeNull();
    });

    it('names the lookup step when checkDBForIngredient rejects', async () => {
        const progress = freshProgress();

        await expect(
            resolveIngredientLink({ kind: 'new', ingredient: { name: 'tomato sauce' } }, progress, {
                checkDBForIngredient: vi.fn().mockRejectedValue(new Error('down'))
            })
        ).rejects.toThrow('down');
        expect(progress.failedStep).toBe('Could not look up ingredient');
    });

    it('names the create step when createIngredient rejects', async () => {
        mockedIngredients.createIngredient.mockRejectedValueOnce(new Error('dup'));
        const progress = freshProgress();

        await expect(
            resolveIngredientLink({ kind: 'new', ingredient: { name: 'tomato sauce' } }, progress, {
                checkDBForIngredient: vi.fn().mockResolvedValue(0)
            })
        ).rejects.toThrow('dup');
        expect(progress.failedStep).toBe('Could not create ingredient');
        expect(progress.savedNote).toBeNull();
    });
});

describe('saveProductLinks', () => {
    const deps = { checkDBForIngredient: vi.fn() };

    it('resets storeOrder when the store changes and returns the updated product', async () => {
        const updated: Product = { ...sauceProduct, store_id: 3, storeOrder: null };
        mockedProducts.updateProduct.mockResolvedValueOnce(updated);

        await expect(
            saveProductLinks(
                sauceProduct,
                { ingredient: { kind: 'existing', id: 7 }, store_id: 3 },
                freshProgress(),
                deps
            )
        ).resolves.toBe(updated);
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(1, {
            ingredient_id: 7,
            store_id: 3,
            storeOrder: null
        });
    });

    it('sends no storeOrder key when the store is unchanged', async () => {
        mockedProducts.updateProduct.mockResolvedValueOnce({ ...sauceProduct, store_id: 3 });

        await saveProductLinks(
            { ...sauceProduct, store_id: 3 },
            { ingredient: null, store_id: 3 },
            freshProgress(),
            deps
        );
        const body = mockedProducts.updateProduct.mock.calls[0][1];
        expect(body).toEqual({ ingredient_id: null, store_id: 3 });
        expect(body).not.toHaveProperty('storeOrder');
    });

    it('treats an undefined product store_id as null (no store change)', async () => {
        mockedProducts.updateProduct.mockResolvedValueOnce(sauceProduct);

        await saveProductLinks(
            sauceProduct,
            { ingredient: { kind: 'existing', id: 7 }, store_id: null },
            freshProgress(),
            deps
        );
        expect(mockedProducts.updateProduct.mock.calls[0][1]).not.toHaveProperty('storeOrder');
    });

    it('names the product step when the PUT rejects', async () => {
        mockedProducts.updateProduct.mockRejectedValueOnce(new Error('409'));
        const progress = freshProgress();

        await expect(
            saveProductLinks(sauceProduct, { ingredient: null, store_id: 3 }, progress, deps)
        ).rejects.toThrow('409');
        expect(progress.failedStep).toBe('Could not update product');
    });
});

describe('productEditChanged', () => {
    it('is false for an unchanged store and the same existing ingredient with no update', () => {
        expect(
            productEditChanged(sauceProduct, { ingredient: { kind: 'existing', id: 7 }, store_id: null })
        ).toBe(false);
    });

    it('is false for a null link on a product with no ingredient_id', () => {
        const noIngredient: Product = { ...sauceProduct };
        delete noIngredient.ingredient_id;
        expect(productEditChanged(noIngredient, { ingredient: null, store_id: null })).toBe(false);
    });

    it('is true for a store change', () => {
        expect(
            productEditChanged(sauceProduct, { ingredient: { kind: 'existing', id: 7 }, store_id: 3 })
        ).toBe(true);
    });

    it('is true when the existing ingredient differs from the product ingredient', () => {
        expect(
            productEditChanged(sauceProduct, { ingredient: { kind: 'existing', id: 8 }, store_id: null })
        ).toBe(true);
    });

    it('is true for a null link on a product with an ingredient', () => {
        expect(productEditChanged(sauceProduct, { ingredient: null, store_id: null })).toBe(true);
    });

    it('is true for an existing link on a product with no ingredient', () => {
        expect(
            productEditChanged(
                { ...sauceProduct, ingredient_id: null },
                { ingredient: { kind: 'existing', id: 7 }, store_id: null }
            )
        ).toBe(true);
    });

    it('is true for a new ingredient', () => {
        expect(
            productEditChanged(sauceProduct, {
                ingredient: { kind: 'new', ingredient: { name: 'tomato sauce' } },
                store_id: null
            })
        ).toBe(true);
    });

    it('is true for an existing link with an update', () => {
        expect(
            productEditChanged(sauceProduct, {
                ingredient: { kind: 'existing', id: 7, update: { density: 2 } },
                store_id: null
            })
        ).toBe(true);
    });
});
