// A defined-but-blank value (e.g. `VITE_API_BASE_URL= npm run dev`) is
// probably a mistake, so DEV builds warn once before falling back to `/api`.
let warnedBlankApiBase = false;

// Same-origin by default: the app calls `/api/...` and the Vite dev/preview
// server (later, Phase 4's reverse proxy) forwards it to the backend, which
// has no path prefix. `VITE_API_BASE_URL` overrides it at build time for
// direct-to-backend use under plain `npm run dev` only (e.g.
// `VITE_API_BASE_URL=http://localhost:8000 npm run dev`); under `dev:lan` it
// defeats the purpose: a phone's `localhost` is the phone itself, and a
// non-localhost `http://` backend URL would be blocked as mixed content on an
// `https://` page. A trailing slash is stripped because every endpoint literal
// starts with `/`; `VITE_API_BASE_URL=/` therefore means "same origin, no prefix".
export function resolveApiBase(raw: string | undefined): string {
    const trimmed = raw?.trim() ?? '';
    if (trimmed === '') {
        if (raw !== undefined && import.meta.env.DEV && !warnedBlankApiBase) {
            warnedBlankApiBase = true;
            console.warn('VITE_API_BASE_URL is set but blank; falling back to the same-origin /api base.');
        }
        return '/api';
    }
    return trimmed.replace(/\/+$/, '');
}

const API_BASE_URL = resolveApiBase(import.meta.env.VITE_API_BASE_URL);

// Error thrown for non-2xx responses, carrying the HTTP status so callers can
// branch on it (e.g. productsAPI.getProductByBarcode maps 404 → null).
export class APIError extends Error {
    status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = 'APIError';
        this.status = status;
    }
}

// FastAPI `detail` may be a string or structured data (422 validation errors
// return an array of objects); stringify non-string detail so the APIError
// message never degrades to "[object Object]".
function errorMessage(detail: unknown, status: number): string {
    if (typeof detail === 'string') return detail;
    if (detail !== null && detail !== undefined) return JSON.stringify(detail);
    return `HTTP error! status: ${status}`;
}

// 404s are an expected outcome for lookups (e.g. unknown-barcode scans), so
// they rethrow without the console noise; everything else is logged.
function isExpected404(error: unknown): boolean {
    return error instanceof APIError && error.status === 404;
}

export class BaseAPI {
    async request<T>(
        endpoint: string,
        options: RequestInit = {}
    ): Promise<T> {

        const url = `${API_BASE_URL}${endpoint}`;

        const config: RequestInit = {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...options.headers,
            },
        };

        try {
            const response = await fetch(url, config);

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new APIError(
                    errorMessage(errorData.detail, response.status),
                    response.status
                );
            }

            return await response.json();
        } catch (error) {
            if (!isExpected404(error)) {
                console.error(`API request failed for ${endpoint}:`, error);
            }
            throw error;
        }
    }

    async requestText(
        endpoint: string,
        options: RequestInit = {}
    ): Promise<string> {

        const url = `${API_BASE_URL}${endpoint}`;

        const config: RequestInit = {
            ...options,
            headers: {
                ...options.headers,
            },
        };

        try {
            const response = await fetch(url, config);

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new APIError(
                    errorMessage(errorData.detail, response.status),
                    response.status
                );
            }

            return await response.text();
        } catch (error) {
            if (!isExpected404(error)) {
                console.error(`API request failed for ${endpoint}:`, error);
            }
            throw error;
        }
    }
}
