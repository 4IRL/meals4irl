import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { productsAPI } from '../productsAPI';
import { APIError } from '../baseAPI';

// Builds a minimal fetch Response stub. `detail` feeds the FastAPI-style error
// body that BaseAPI unwraps into APIError.
function fetchResponse(status: number, body: object) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as Response;
}

const ragu = {
    id: 1,
    barcode: '036200002506',
    format: 'ean_13',
    name: 'Old World Style Traditional Spaghetti Sauce',
    brand: 'Ragu',
    containerSize: 24,
    containerUnit: 'fl oz',
    ingredient_id: 7,
};

describe('productsAPI.getProductByBarcode', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        // BaseAPI logs non-404 failures before rethrowing; keep test output clean.
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('returns the product on a barcode hit', async () => {
        fetchMock.mockResolvedValue(fetchResponse(200, ragu));

        const product = await productsAPI.getProductByBarcode('036200002506');

        expect(product).toEqual(ragu);
        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/product/by_barcode/036200002506',
            expect.any(Object)
        );
    });

    it('maps 404 (unknown barcode) to null instead of throwing', async () => {
        fetchMock.mockResolvedValue(fetchResponse(404, { detail: 'Product not found.' }));

        await expect(productsAPI.getProductByBarcode('000000000000')).resolves.toBeNull();
    });

    it('still throws APIError for non-404 failures', async () => {
        fetchMock.mockResolvedValue(fetchResponse(500, { detail: 'boom' }));

        await expect(productsAPI.getProductByBarcode('036200002506')).rejects.toThrow(APIError);
    });

    it('returns null for an empty/whitespace barcode without issuing a request', async () => {
        await expect(productsAPI.getProductByBarcode('')).resolves.toBeNull();
        await expect(productsAPI.getProductByBarcode('   ')).resolves.toBeNull();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('returns null for a dot-only barcode without issuing a request', async () => {
        // encodeURIComponent leaves dots intact, so "." / ".." would become dot
        // path segments and URL normalization would retarget the request.
        await expect(productsAPI.getProductByBarcode('.')).resolves.toBeNull();
        await expect(productsAPI.getProductByBarcode('..')).resolves.toBeNull();
        await expect(productsAPI.getProductByBarcode(' ... ')).resolves.toBeNull();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('URL-encodes barcodes so path-unsafe characters cannot break the route', async () => {
        fetchMock.mockResolvedValue(fetchResponse(404, { detail: 'Product not found.' }));

        await productsAPI.getProductByBarcode('AB/12 #3');

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/product/by_barcode/AB%2F12%20%233',
            expect.any(Object)
        );
    });
});
