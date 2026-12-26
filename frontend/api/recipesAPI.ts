import { Recipe, RecipeCreate, RecipeCreateWithNested, RecipeUpdate } from "@/types/MealPlanTypes";
import type { RecipeDraft, RecipeDraftRequest } from "@/types/RecipeDraftTypes";
import { BaseAPI } from "./baseAPI";

class RecipesAPI extends BaseAPI {
    async createRecipe(recipeItem: RecipeCreate | RecipeCreateWithNested): Promise<Recipe> {
        return this.request<Recipe>('/recipe', {
            method: 'POST',
            body: JSON.stringify(recipeItem),
        });
    }

    // Reads a pasted recipe into a draft to review; nothing is saved.
    async draftRecipe(rawText: string): Promise<RecipeDraft> {
        const body: RecipeDraftRequest = { rawText };
        return this.request<RecipeDraft>('/recipe/draft', {
            method: 'POST',
            body: JSON.stringify(body),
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