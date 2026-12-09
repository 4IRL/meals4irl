import { Recipe, RecipeCreate, RecipeUpdate } from "@/types/MealPlanTypes";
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

    async getRecipeCanonical(recipeId: number): Promise<string> {
        return this.requestText(`/recipe/${recipeId}/canonical`);
    }

    async updateRecipe(recipeId: number, recipe: RecipeUpdate): Promise<Recipe> {
        return this.request<Recipe>(`/recipe/${recipeId}`, {
            method: 'PUT',
            body: JSON.stringify(recipe),
        });
    }

    async deleteRecipe(recipeId: number): Promise<Recipe> {
        return this.request<Recipe>(`/recipe/${recipeId}`, {
            method: 'DELETE',
        });
    }
}

export const recipesAPI = new RecipesAPI();