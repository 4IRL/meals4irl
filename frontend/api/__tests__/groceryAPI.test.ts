import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { groceryAPI } from '@/api/groceryAPI';
import { APIError } from '@/api/baseAPI';

// Minimal fetch Response stub (same pattern as storesAPI.test.ts).
function fetchResponse(status: number, body: object) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as Response;
}

const milkLine = {
    id: 5,
    product_id: 3,
    ingredient_id: null,
    qty: 1,
    unit: null,
    checked: false,
    source: 'manual',
    product: null,
    ingredient: null,
};

describe('groceryAPI requests', () => {
    let fetchMock: Mock<typeof fetch>;

    beforeEach(() => {
        fetchMock = vi.fn().mockResolvedValue(fetchResponse(200, milkLine));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('getGroceryItems GETs the unchecked list at /grocery_items/ with no query', async () => {
        fetchMock.mockResolvedValue(fetchResponse(200, [milkLine]));

        const items = await groceryAPI.getGroceryItems();

        expect(items).toEqual([milkLine]);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/grocery_items/');
        expect(options?.method).toBeUndefined(); // default GET
        expect(options?.body).toBeUndefined();
    });

    it('getGroceryItems(true) asks for checked lines too', async () => {
        fetchMock.mockResolvedValue(fetchResponse(200, [milkLine]));

        await groceryAPI.getGroceryItems(true);

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/grocery_items/?include_checked=true');
        expect(options?.method).toBeUndefined();
    });

    it('createGroceryItem POSTs the line to /grocery_item', async () => {
        const item = await groceryAPI.createGroceryItem({ product_id: 3, qty: 1 });

        expect(item).toEqual(milkLine);
        expect(fetchMock).toHaveBeenCalledWith(
            '/api/grocery_item',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ product_id: 3, qty: 1 }),
            })
        );
    });

    it('updateGroceryItem PUTs the partial update to /grocery_item/{id}', async () => {
        await groceryAPI.updateGroceryItem(5, { checked: true });

        expect(fetchMock).toHaveBeenCalledWith(
            '/api/grocery_item/5',
            expect.objectContaining({
                method: 'PUT',
                body: JSON.stringify({ checked: true }),
            })
        );
    });

    it('updateGroceryItem sends the check-off restock fields in the PUT body', async () => {
        const update = { checked: true, restock_product_id: 3, restockQty: 2 };

        await groceryAPI.updateGroceryItem(5, update);

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/grocery_item/5');
        expect(options?.method).toBe('PUT');
        expect(JSON.parse(options?.body as string)).toEqual(update);
    });

    it('deleteGroceryItem sends a keepalive DELETE to /grocery_item/{id} with no body', async () => {
        await groceryAPI.deleteGroceryItem(5);

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/grocery_item/5');
        expect(options?.method).toBe('DELETE');
        expect(options?.keepalive).toBe(true);
        expect(options?.body).toBeUndefined();
    });

    it('generateGroceryList POSTs the local start date, ignoring the clock time', async () => {
        const result = {
            lines: [], lowered: [], removed: [], notNeeded: [], coversFrom: '2026-12-05', coversTo: '2026-12-12',
            manualConflicts: [], unresolved: [], sufficient: true, reset: []
        };
        fetchMock.mockResolvedValue(fetchResponse(200, result));

        await expect(groceryAPI.generateGroceryList(new Date(2026, 11, 6, 15, 30))).resolves.toEqual(result);

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/grocery_items/generate?start_date=2026-12-06&take_off=true');
        expect(options?.method).toBe('POST');
        expect(options?.body).toBeUndefined();
    });

    it('generateGroceryList fills in what an older backend does not send', async () => {
        const older = { lines: [], manualConflicts: [], unresolved: [], sufficient: true, reset: [] };
        fetchMock.mockResolvedValue(fetchResponse(200, older));

        await expect(groceryAPI.generateGroceryList(new Date(2026, 11, 6))).resolves.toEqual({
            ...older, lowered: [], removed: [], notNeeded: [], coversFrom: '2026-12-06', coversTo: '2026-12-12'
        });
    });

    it('rejects with an APIError carrying the backend status and detail', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockResolvedValue(fetchResponse(409, { detail: 'Line conflicts with an existing line.' }));

        const request = groceryAPI.createGroceryItem({ product_id: 3, qty: 1 });

        await expect(request).rejects.toBeInstanceOf(APIError);
        await expect(request).rejects.toMatchObject({
            status: 409,
            message: 'Line conflicts with an existing line.',
        });
    });
});
