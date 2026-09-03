import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { roomsAPI } from '@/api/roomsAPI';

// Minimal fetch Response stub (same pattern as pantryAPI.test.ts).
function fetchResponse(status: number, body: object) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as Response;
}

const pantryRoom = { id: 3, name: 'Pantry', parent_id: 1 };

describe('roomsAPI CRUD requests', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn().mockResolvedValue(fetchResponse(200, pantryRoom));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('createRoom POSTs the new room to /room', async () => {
        await roomsAPI.createRoom({ name: 'Pantry', parent_id: 1 });

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/room',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ name: 'Pantry', parent_id: 1 }),
            })
        );
    });

    it('getRooms GETs the collection at /rooms/', async () => {
        fetchMock.mockResolvedValue(fetchResponse(200, [pantryRoom]));

        const rooms = await roomsAPI.getRooms();

        expect(rooms).toEqual([pantryRoom]);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('http://localhost:8000/rooms/');
        expect(options.method).toBeUndefined(); // default GET
        expect(options.body).toBeUndefined();
    });

    it('getRoom GETs a single room by id', async () => {
        const room = await roomsAPI.getRoom(3);

        expect(room).toEqual(pantryRoom);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('http://localhost:8000/room/3');
        expect(options.method).toBeUndefined(); // default GET
        expect(options.body).toBeUndefined();
    });

    it('updateRoom PUTs a partial update to /room/{id}', async () => {
        await roomsAPI.updateRoom(3, { name: 'Cellar' });

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/room/3',
            expect.objectContaining({
                method: 'PUT',
                body: JSON.stringify({ name: 'Cellar' }),
            })
        );
    });

    it('updateRoom sends parent_id: null to reparent a room to top level', async () => {
        await roomsAPI.updateRoom(3, { parent_id: null });

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:8000/room/3',
            expect.objectContaining({
                method: 'PUT',
                // JSON must carry an explicit null (not omit the key) — the
                // backend treats an absent parent_id as "leave unchanged".
                body: '{"parent_id":null}',
            })
        );
    });

    it('deleteRoom sends DELETE to /room/{id} with no body', async () => {
        await roomsAPI.deleteRoom(3);

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('http://localhost:8000/room/3');
        expect(options.method).toBe('DELETE');
        expect(options.body).toBeUndefined();
    });
});
