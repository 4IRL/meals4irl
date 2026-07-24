import { PantryItem, PantryItemCreate, PantryItemUpdate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

// Optional filters mirroring the backend's GET /pantry_items/ query params
// (backend/routers/pantry.py). The scan flow passes `product_id` +
// `include_unlisted: true` so archived instances stay matchable/restorable.
export interface PantryItemFilters {
    product_id?: number;
    barcode?: string;
    include_unlisted?: boolean;
}

class PantryAPI extends BaseAPI {
    async createPantryItem(pantryItem: PantryItemCreate): Promise<PantryItem> {
        return this.request<PantryItem>('/pantry_item', {
            method: 'POST',
            body: JSON.stringify(pantryItem),
        });
    }

    async getPantryItems(filters?: PantryItemFilters): Promise<PantryItem[]> {
        const params = new URLSearchParams();
        if (filters?.product_id !== undefined) params.set('product_id', String(filters.product_id));
        if (filters?.barcode !== undefined) params.set('barcode', filters.barcode);
        if (filters?.include_unlisted) params.set('include_unlisted', 'true');
        const query = params.toString();
        return this.request<PantryItem[]>(`/pantry_items/${query ? `?${query}` : ''}`);
    }

    // PUT is a partial update — see PantryItemUpdate for null-vs-omit semantics.
    async updatePantry(pantryId: number, pantry_item: PantryItemUpdate): Promise<PantryItem> {
        return this.request<PantryItem>(`/pantry_item/${pantryId}`, {
            method: 'PUT',
            body: JSON.stringify(pantry_item),
        });
    }

    async deletePantryItem(pantryId: number): Promise<PantryItem> {
        return this.request<PantryItem>(`/pantry_item/${pantryId}`, {
            method: 'DELETE',
        });
    }
}

export const pantryAPI = new PantryAPI();