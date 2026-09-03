import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APIError, BaseAPI } from '@/api/baseAPI';

// Builds a minimal fetch Response stub for testing error handling.
function fetchResponse(status: number, body: object) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as Response;
}

// `request<T>` resolves to `unknown` when T is unspecified, so a caught rejection
// needs narrowing before `status`/`message` can be read. Doubles as the
// instanceof assertion each test would otherwise make inline.
function expectAPIError(caught: unknown): APIError {
    expect(caught).toBeInstanceOf(APIError);
    return caught as APIError;
}

describe('BaseAPI error handling', () => {
    let fetchMock: ReturnType<typeof vi.fn>;
    let baseAPI: BaseAPI;

    beforeEach(() => {
        baseAPI = new BaseAPI();
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        // BaseAPI logs non-404 failures before rethrowing; keep test output clean.
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe('errorMessage handling', () => {
        it('handles string detail as-is', async () => {
            const detail = 'Product not found.';
            fetchMock.mockResolvedValue(fetchResponse(404, { detail }));

            const error = expectAPIError(
                await baseAPI.request('/product/1').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(404);
            expect(error.message).toBe(detail);
        });

        it('JSON-stringifies structured detail (FastAPI 422 validation errors)', async () => {
            const detail = [
                { msg: 'Field required', loc: ['body', 'name'] },
                { msg: 'Value error, containerSize must be positive', loc: ['body', 'containerSize'] },
            ];
            fetchMock.mockResolvedValue(fetchResponse(422, { detail }));

            const error = expectAPIError(
                await baseAPI.request('/product').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(422);
            expect(error.message).toBe(JSON.stringify(detail));
            expect(error.message).not.toContain('[object Object]');
        });

        it('handles null detail with status-based fallback', async () => {
            fetchMock.mockResolvedValue(fetchResponse(500, { detail: null }));

            const error = expectAPIError(
                await baseAPI.request('/product/1').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(500);
            expect(error.message).toBe('HTTP error! status: 500');
        });

        it('handles undefined detail with status-based fallback', async () => {
            fetchMock.mockResolvedValue(fetchResponse(500, { detail: undefined }));

            const error = expectAPIError(
                await baseAPI.request('/product/1').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(500);
            expect(error.message).toBe('HTTP error! status: 500');
        });

        it('handles missing detail property with status-based fallback', async () => {
            fetchMock.mockResolvedValue(fetchResponse(500, {}));

            const error = expectAPIError(
                await baseAPI.request('/product/1').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(500);
            expect(error.message).toBe('HTTP error! status: 500');
        });

        it('JSON-stringifies complex nested structured detail', async () => {
            const detail = {
                error: 'Integrity constraint violated',
                fields: {
                    barcode: ['A product with this barcode already exists'],
                    room_id: ['Referenced room does not exist'],
                },
            };
            fetchMock.mockResolvedValue(fetchResponse(409, { detail }));

            const error = expectAPIError(
                await baseAPI.request('/product').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(409);
            expect(error.message).toBe(JSON.stringify(detail));
            expect(error.message).not.toContain('[object Object]');
        });

        it('JSON-stringifies non-string primitive detail (number)', async () => {
            const detail = 42;
            fetchMock.mockResolvedValue(fetchResponse(400, { detail }));

            const error = expectAPIError(
                await baseAPI.request('/product').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(400);
            expect(error.message).toBe(JSON.stringify(detail));
        });

        it('JSON-stringifies non-string primitive detail (boolean)', async () => {
            const detail = false;
            fetchMock.mockResolvedValue(fetchResponse(400, { detail }));

            const error = expectAPIError(
                await baseAPI.request('/product').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(400);
            expect(error.message).toBe(JSON.stringify(detail));
        });

        it('logs errors to console for non-404 responses', async () => {
            fetchMock.mockResolvedValue(fetchResponse(500, { detail: 'Server error' }));

            await baseAPI.request('/product/1').catch(() => {
                /* swallow */
            });

            expect(console.error).toHaveBeenCalledWith(
                expect.stringMatching(/API request failed for/),
                expect.any(Error)
            );
        });

        it('does not log 404 errors to console', async () => {
            vi.restoreAllMocks(); // Clear the console.error mock
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            fetchMock.mockResolvedValue(fetchResponse(404, { detail: 'Not found' }));

            await baseAPI.request('/product/1').catch(() => {
                /* swallow */
            });

            expect(consoleErrorSpy).not.toHaveBeenCalled();
            consoleErrorSpy.mockRestore();
        });
    });

    describe('requestText error handling', () => {
        it('JSON-stringifies structured detail in requestText', async () => {
            const detail = [{ msg: 'Invalid CSV format', loc: ['body', 'file'] }];
            fetchMock.mockResolvedValue(
                fetchResponse(422, { detail })
            );

            const error = expectAPIError(
                await baseAPI.requestText('/import').catch((caughtError: unknown) => caughtError),
            );
            expect(error.status).toBe(422);
            expect(error.message).toBe(JSON.stringify(detail));
        });
    });
});
