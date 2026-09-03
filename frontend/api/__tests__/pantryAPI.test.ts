import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pantryAPI } from '@/api/pantryAPI';

// Minimal fetch Response stub (same pattern as productsAPI.test.ts).
function fetchResponse(status: number, body: object) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

describe('pantryAPI.getPantryItems filters', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn().mockResolvedValue(fetchResponse(200, []));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('requests the bare collection when no filters are given', async () => {
        await pantryAPI.getPantryItems();

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/pantry_items/',
            expect.any(Object)
        );
    });

    it('passes product_id and include_unlisted as query params (the scan-flow shape)', async () => {
        await pantryAPI.getPantryItems({ product_id: 1, include_unlisted: true });

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/pantry_items/?product_id=1&include_unlisted=true',
            expect.any(Object)
        );
    });

    it('omits include_unlisted when false and URL-encodes the barcode filter', async () => {
        await pantryAPI.getPantryItems({ barcode: '0 36', include_unlisted: false });

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/pantry_items/?barcode=0+36',
            expect.any(Object)
        );
    });
});
