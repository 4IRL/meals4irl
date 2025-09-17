import { PantryItem, PantryItemCreate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class PantryAPI extends BaseAPI {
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