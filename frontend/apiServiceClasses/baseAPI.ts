const API_BASE_URL = 'http://localhost:8000';

export class BaseAPI {
    // endpoint: string;
    // options: RequestInit;
    // constructor(endpoint: string, options: RequestInit) {
    //     this.endpoint = endpoint
    //     this.options = options
    // }
    async request<T>(
        endpoint: string,
        options: RequestInit = {}
    ): Promise<T> {

        const url = `${API_BASE_URL}${endpoint}`;

        const config: RequestInit = {
            headers: {
                'Content-Type': 'application/json',
                ...options.headers,
            },
            ...options,
        };

        try {
            const response = await fetch(url, config);

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.detail || `HTTP error! status: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error(`API request failed for ${endpoint}:`, error);
            throw error;
        }
    }

    async requestText(
        endpoint: string,
        options: RequestInit = {}
    ): Promise<string> {

        const url = `${API_BASE_URL}${endpoint}`;

        // No default Content-Type: this reads text (e.g. the canonical view),
        // so pass options through as-is rather than forcing a JSON header.
        const config: RequestInit = { ...options };

        try {
            const response = await fetch(url, config);

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.detail || `HTTP error! status: ${response.status}`);
            }

            return await response.text();
        } catch (error) {
            console.error(`API request failed for ${endpoint}:`, error);
            throw error;
        }
    }
}