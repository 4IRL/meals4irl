import { RecipeKind, RecipeKindCreate } from "../types/MealPlanTypes";

const API_BASE_URL = 'http://localhost:8000';

class RecipeKindsAPI {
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

    async createRecipeKind(recipeItem: RecipeKindCreate): Promise<RecipeKind> {
        return this.request<RecipeKind>('/recipe_kind', {
            method: 'POST',
            body: JSON.stringify(recipeItem),
        });
    }

    async getRecipeKinds(): Promise<RecipeKind[]> {
        return this.request<RecipeKind[]>('/recipe_kinds/');
    }

    async updateRecipeKind(recipeKindId: number, RecipeKind: Partial<RecipeKind>): Promise<RecipeKind> {
        return this.request<RecipeKind>(`/recipe_kind/${recipeKindId}`, {
            method: 'PUT',
            body: JSON.stringify(RecipeKind),
        });
    }

    async deleteRecipeKind(recipeKindId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/recipe_kind/${recipeKindId}`, {
            method: 'DELETE',
        });
    }
}

export const recipeKindsAPI = new RecipeKindsAPI();