import { PantryItem, PantryItemCreate } from "../types/MealPlanTypes";

const API_BASE_URL = 'http://localhost:8000';

class PantryAPI {
    private async request<T>(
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

    async createPantryItem(pantryItem: PantryItemCreate): Promise<PantryItem> {
        return this.request<PantryItem>('/pantry_item', {
            method: 'POST',
            body: JSON.stringify(pantryItem),
        });
    }

    async getPantry(): Promise<PantryItem[]> {
        return this.request<PantryItem[]>('/pantry/');
    }

    async updatePantry(pantryId: number, pantry_item: Partial<PantryItem>): Promise<PantryItem> {
        return this.request<PantryItem>(`/pantry_item/${pantryId}`, {
            method: 'PUT',
            body: JSON.stringify(pantry_item),
        });
    }

    async deletePantryItem(pantryId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/pantry_item/${pantryId}`, {
            method: 'DELETE',
        });
    }
}

export const pantryAPI = new PantryAPI();