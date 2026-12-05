import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { storesAPI } from '@/api/storesAPI';

// Minimal fetch Response stub (same pattern as roomsAPI.test.ts).
function fetchResponse(status: number, body: object) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as Response;
}

const costco = { id: 3, name: 'Costco', color: '#2e7d32' };

describe('storesAPI CRUD requests', () => {
    let fetchMock: Mock<typeof fetch>;

    beforeEach(() => {
        fetchMock = vi.fn().mockResolvedValue(fetchResponse(200, costco));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('createStore POSTs the new store to /store', async () => {
        const store = await storesAPI.createStore({ name: 'Costco', color: '#2e7d32' });

        expect(store).toEqual(costco);
        expect(fetchMock).toHaveBeenCalledWith(
            '/api/store',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ name: 'Costco', color: '#2e7d32' }),
            })
        );
    });

    it('getStores GETs the collection at /stores/', async () => {
        fetchMock.mockResolvedValue(fetchResponse(200, [costco]));

        const stores = await storesAPI.getStores();

        expect(stores).toEqual([costco]);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/stores/');
        expect(options?.method).toBeUndefined(); // default GET
        expect(options?.body).toBeUndefined();
    });

    it('getStore GETs a single store by id', async () => {
        const store = await storesAPI.getStore(3);

        expect(store).toEqual(costco);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/store/3');
        expect(options?.method).toBeUndefined(); // default GET
        expect(options?.body).toBeUndefined();
    });

    it('updateStore PUTs only the changed fields to /store/{id}', async () => {
        await storesAPI.updateStore(3, { color: '#123456' });

        expect(fetchMock).toHaveBeenCalledWith(
            '/api/store/3',
            expect.objectContaining({
                method: 'PUT',
                body: JSON.stringify({ color: '#123456' }),
            })
        );
    });

    it('deleteStore sends DELETE to /store/{id} with no body', async () => {
        await storesAPI.deleteStore(3);

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/store/3');
        expect(options?.method).toBe('DELETE');
        expect(options?.body).toBeUndefined();
    });

    it('rejects with the backend status and detail when a delete is refused', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockResolvedValue(fetchResponse(409, { detail: 'Store is used by 1 product.' }));

        await expect(storesAPI.deleteStore(3)).rejects.toMatchObject({
            status: 409,
            message: 'Store is used by 1 product.',
        });
    });
});
