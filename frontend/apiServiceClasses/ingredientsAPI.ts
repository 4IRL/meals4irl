import { Ingredient, IngredientCreate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class IngredientsAPI extends BaseAPI {    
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
        return this.request<Ingredient>(`/ingredient/${ingredientId}`);
    }

    async updateIngredient(ingredientId: number, ingredient: Partial<Ingredient>): Promise<Ingredient> {
        return this.request<Ingredient>(`/ingredient/${ingredientId}`, {
            method: 'PUT',
            body: JSON.stringify(ingredient),
        });
    }

    async deleteIngredient(ingredientId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/ingredient/${ingredientId}`, {
            method: 'DELETE',
        });
    }
}

export const ingredientsAPI = new IngredientsAPI();