import { RecipeKind, RecipeKindCreate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class RecipeKindsAPI extends BaseAPI {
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