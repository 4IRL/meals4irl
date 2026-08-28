import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ingredientsAPI } from '../ingredientsAPI';

// Minimal fetch Response stub (same pattern as pantryAPI.test.ts).
function fetchResponse(status: number, body: object) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

describe('ingredientsAPI.convertIngredientUnit URL construction', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn().mockResolvedValue(fetchResponse(200, {
            ingredient_id: 1,
            qty: 2,
            from_unit: 'g',
            to_unit: 'kg',
            converted_qty: 0.002
        }));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('builds the convert URL from id, qty, and plain units', async () => {
        await ingredientsAPI.convertIngredientUnit(1, 2, 'g', 'kg');

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/ingredient/1/convert?qty=2&from_unit=g&to_unit=kg',
            expect.any(Object)
        );
    });

    // encodeURIComponent (not URLSearchParams) builds this URL, so a space
    // encodes as %20 (not +) and the non-ASCII 'cm³' as %C2%B3 — asserting
    // both unit params actually get encoded.
    it('percent-encodes space-containing and non-ASCII units on both sides', async () => {
        await ingredientsAPI.convertIngredientUnit(1, 2, 'fl oz', 'cm³');

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/ingredient/1/convert?qty=2&from_unit=fl%20oz&to_unit=cm%C2%B3',
            expect.any(Object)
        );
    });
});
