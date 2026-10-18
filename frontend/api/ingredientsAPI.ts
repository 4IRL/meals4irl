import { Ingredient, IngredientConversionResult, IngredientCreate, IngredientUpdate } from "@/types/MealPlanTypes";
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

    async updateIngredient(ingredientId: number, ingredient: IngredientUpdate): Promise<Ingredient> {
        return this.request<Ingredient>(`/ingredient/${ingredientId}`, {
            method: 'PUT',
            body: JSON.stringify(ingredient),
        });
    }

    // Unit values can contain spaces ('fl oz') and non-ASCII characters ('cm³'),
    // so both unit params are encodeURIComponent-encoded into the query string.
    async convertIngredientUnit(id: number, qty: number, fromUnit: string, toUnit: string): Promise<IngredientConversionResult> {
        return this.request<IngredientConversionResult>(
            `/ingredient/${id}/convert?qty=${qty}&from_unit=${encodeURIComponent(fromUnit)}&to_unit=${encodeURIComponent(toUnit)}`
        );
    }

    async deleteIngredient(ingredientId: number): Promise<Ingredient> {
        return this.request<Ingredient>(`/ingredient/${ingredientId}`, {
            method: 'DELETE',
        });
    }
}

export const ingredientsAPI = new IngredientsAPI();