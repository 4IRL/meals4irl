import { Recipe, RecipeCreate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class RecipesAPI extends BaseAPI {
    async createRecipe(recipeItem: RecipeCreate): Promise<Recipe> {
        return this.request<Recipe>('/recipe', {
            method: 'POST',
            body: JSON.stringify(recipeItem),
        });
    }

    async getRecipes(): Promise<Recipe[]> {
        return this.request<Recipe[]>('/recipes/');
    }

    async getRecipe(recipeId: number): Promise<Recipe> {
        return this.request<Recipe>(`/recipe/${recipeId}`);
    }

    async updateRecipe(recipeId: number, recipe: Partial<Recipe>): Promise<Recipe> {
        return this.request<Recipe>(`/recipe/${recipeId}`, {
            method: 'PUT',
            body: JSON.stringify(recipe),
        });
    }

    async deleteRecipe(recipeId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/recipe/${recipeId}`, {
            method: 'DELETE',
        });
    }
}

export const recipesAPI = new RecipesAPI();