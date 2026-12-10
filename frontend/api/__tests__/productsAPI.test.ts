import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { productsAPI } from '@/api/productsAPI';
import { APIError } from '@/api/baseAPI';
import { ProductCreate } from '@/types/MealPlanTypes';

// Builds a minimal fetch Response stub. `detail` feeds the FastAPI-style error
// body that BaseAPI unwraps into APIError.
function fetchResponse(status: number, body: object) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as Response;
}

// Create payload: `ragu` without the server-assigned id.
const raguCreate: ProductCreate = {
    barcode: '036200002506',
    format: 'ean_13',
    name: 'Old World Style Traditional Spaghetti Sauce',
    brand: 'Ragu',
    containerSize: 24,
    containerUnit: 'fl oz',
    ingredient_id: 7,
};

const ragu = { id: 1, ...raguCreate };

describe('productsAPI.getProductByBarcode', () => {
    let fetchMock: Mock<typeof fetch>;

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
            '/api/product/by_barcode/036200002506',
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
            '/api/product/by_barcode/AB%2F12%20%233',
            expect.any(Object)
        );
    });

    it('sends the trimmed barcode so incidental surrounding whitespace still matches a stored, normalized barcode', async () => {
        fetchMock.mockResolvedValue(fetchResponse(200, ragu));

        await productsAPI.getProductByBarcode('  036200002506  ');

        expect(fetchMock).toHaveBeenCalledWith(
            '/api/product/by_barcode/036200002506',
            expect.any(Object)
        );
    });
});

describe('productsAPI CRUD requests', () => {
    let fetchMock: Mock<typeof fetch>;

    beforeEach(() => {
        fetchMock = vi.fn().mockResolvedValue(fetchResponse(200, ragu));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('createProduct POSTs the new product to /product', async () => {
        const product = await productsAPI.createProduct(raguCreate);

        expect(product).toEqual(ragu);
        expect(fetchMock).toHaveBeenCalledWith(
            '/api/product',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify(raguCreate),
            })
        );
    });

    it('getProducts GETs the collection at /products/', async () => {
        fetchMock.mockResolvedValue(fetchResponse(200, [ragu]));

        const products = await productsAPI.getProducts();

        expect(products).toEqual([ragu]);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/products/');
        expect(options?.method).toBeUndefined(); // default GET
        expect(options?.body).toBeUndefined();
    });

    it('getProduct GETs a single product by id', async () => {
        const product = await productsAPI.getProduct(1);

        expect(product).toEqual(ragu);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/product/1');
        expect(options?.method).toBeUndefined(); // default GET
        expect(options?.body).toBeUndefined();
    });

    it('updateProduct PUTs a partial update to /product/{id}', async () => {
        await productsAPI.updateProduct(1, { brand: 'Ragu Foods' });

        expect(fetchMock).toHaveBeenCalledWith(
            '/api/product/1',
            expect.objectContaining({
                method: 'PUT',
                body: JSON.stringify({ brand: 'Ragu Foods' }),
            })
        );
    });

    it('moveBarcode POSTs the barcode to /product/{id}/barcode', async () => {
        await productsAPI.moveBarcode(5, { barcode: '036200002506', format: 'upc_a' });

        expect(fetchMock).toHaveBeenCalledWith(
            '/api/product/5/barcode',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ barcode: '036200002506', format: 'upc_a' }),
            })
        );
    });

    it('deleteProduct sends DELETE to /product/{id} with no body', async () => {
        await productsAPI.deleteProduct(1);

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/product/1');
        expect(options?.method).toBe('DELETE');
        expect(options?.body).toBeUndefined();
    });
});
