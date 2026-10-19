import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { APIError, BaseAPI, resolveApiBase } from '@/api/baseAPI';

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

describe('resolveApiBase', () => {
    // Blank inputs trigger the one-time DEV warning; keep test output clean.
    beforeEach(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('defaults to /api when the value is undefined', () => {
        expect(resolveApiBase(undefined)).toBe('/api');
    });

    it('defaults to /api when the value is empty', () => {
        expect(resolveApiBase('')).toBe('/api');
    });

    it('defaults to /api when the value is whitespace only', () => {
        expect(resolveApiBase('   ')).toBe('/api');
    });

    it('keeps an absolute base as-is', () => {
        expect(resolveApiBase('http://localhost:8000')).toBe('http://localhost:8000');
    });

    it('strips a trailing slash from an absolute base', () => {
        expect(resolveApiBase('http://localhost:8000/')).toBe('http://localhost:8000');
    });

    it('strips every trailing slash, not just one', () => {
        expect(resolveApiBase('http://localhost:8000//')).toBe('http://localhost:8000');
    });

    it('strips a trailing slash from a relative base', () => {
        expect(resolveApiBase('/api/')).toBe('/api');
    });

    it('maps a bare slash to same origin with no prefix', () => {
        expect(resolveApiBase('/')).toBe('');
    });
});

// The blank-value warning uses a module-level once-flag, so each test imports
// a fresh copy of the module to start with the flag unset.
describe('resolveApiBase blank-value warning', () => {
    let warnSpy: ReturnType<typeof vi.spyOn>;

    async function freshResolveApiBase() {
        vi.resetModules();
        return (await import('@/api/baseAPI')).resolveApiBase;
    }

    beforeEach(() => {
        // Pin the ambient value so the module-load call never sets the flag.
        vi.stubEnv('VITE_API_BASE_URL', undefined);
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it('warns once in DEV when the value is defined but blank', async () => {
        const freshResolve = await freshResolveApiBase();
        expect(freshResolve('   ')).toBe('/api');
        expect(freshResolve('')).toBe('/api');
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('VITE_API_BASE_URL is set but blank'));
    });

    it('does not warn when the value is undefined', async () => {
        const freshResolve = await freshResolveApiBase();
        expect(freshResolve(undefined)).toBe('/api');
        expect(warnSpy).not.toHaveBeenCalled();
    });

    it('does not warn for a non-blank value', async () => {
        const freshResolve = await freshResolveApiBase();
        expect(freshResolve('/')).toBe('');
        expect(warnSpy).not.toHaveBeenCalled();
    });

    it('does not warn outside DEV', async () => {
        vi.stubEnv('DEV', false);
        const freshResolve = await freshResolveApiBase();
        expect(freshResolve('')).toBe('/api');
        expect(warnSpy).not.toHaveBeenCalled();
    });

    it('warns at module load when VITE_API_BASE_URL is stubbed blank', async () => {
        vi.stubEnv('VITE_API_BASE_URL', '  ');
        await freshResolveApiBase();
        expect(warnSpy).toHaveBeenCalledTimes(1);
    });
});

describe('BaseAPI', () => {
    let fetchMock: Mock<typeof fetch>;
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

    describe('URL composition', () => {
        it('prefixes request() endpoints with the /api base', async () => {
            fetchMock.mockResolvedValue(fetchResponse(200, []));
            await baseAPI.request('/rooms/');
            expect(fetchMock).toHaveBeenCalledWith(
                '/api/rooms/',
                expect.objectContaining({ headers: expect.objectContaining({ 'Content-Type': 'application/json' }) }),
            );
        });

        it('prefixes requestText() endpoints with the /api base', async () => {
            fetchMock.mockResolvedValue({ ...fetchResponse(200, {}), text: async () => '# Title' } as Response);
            const result = await baseAPI.requestText('/recipe/1/canonical');
            expect(fetchMock).toHaveBeenCalledWith('/api/recipe/1/canonical', expect.any(Object));
            expect(result).toBe('# Title');
        });
    });

    describe('VITE_API_BASE_URL override', () => {
        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('uses the env value as the base at module load', async () => {
            vi.stubEnv('VITE_API_BASE_URL', 'http://example.test/');
            vi.resetModules();
            const { BaseAPI: FreshBaseAPI } = await import('@/api/baseAPI');
            fetchMock.mockResolvedValue(fetchResponse(200, []));
            await new FreshBaseAPI().request('/rooms/');
            expect(fetchMock).toHaveBeenCalledWith('http://example.test/rooms/', expect.any(Object));
        });

        it('treats VITE_API_BASE_URL=/ as same origin with no prefix', async () => {
            vi.stubEnv('VITE_API_BASE_URL', '/');
            vi.resetModules();
            const { BaseAPI: FreshBaseAPI } = await import('@/api/baseAPI');
            fetchMock.mockResolvedValue(fetchResponse(200, []));
            await new FreshBaseAPI().request('/rooms/');
            expect(fetchMock).toHaveBeenCalledWith('/rooms/', expect.any(Object));
        });
    });
});
