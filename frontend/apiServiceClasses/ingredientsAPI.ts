import { Ingredient, IngredientCreate } from "../types/MealPlanTypes";

const API_BASE_URL = 'http://localhost:8000';

class IngredientsAPI {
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
    
    async createIngredient(ingredient: IngredientCreate): Promise<Ingredient> {
        return this.request<Ingredient>('/ingredient', {
            method: 'POST',
            body: JSON.stringify(ingredient),
        });
    }

    async getIngredients(): Promise<Ingredient[]> {
        return this.request<Ingredient[]>('/ingredients/');
    }

    async getIngredient(ingredientId: number): Promise<Ingredient> {
        return this.request<Ingredient>(`/ingredients/${ingredientId}`);
    }

    async updateIngredient(ingredientId: number, ingredient: Partial<Ingredient>): Promise<Ingredient> {
        return this.request<Ingredient>(`/ingredients/${ingredientId}`, {
            method: 'PUT',
            body: JSON.stringify(ingredient),
        });
    }

    async deleteIngredient(ingredientId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/ingredients/${ingredientId}`, {
            method: 'DELETE',
        });
    }
}

export const ingredientsAPI = new IngredientsAPI();