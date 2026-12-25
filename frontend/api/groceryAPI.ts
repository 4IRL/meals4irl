import {
    GroceryGenerateResult,
    GroceryListItem,
    GroceryListItemCreate,
    GroceryListItemUpdate,
} from "@/types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class GroceryAPI extends BaseAPI {
    // Unchecked lines only unless includeChecked; the backend orders them by id.
    async getGroceryItems(includeChecked = false): Promise<GroceryListItem[]> {
        const query = includeChecked ? '?include_checked=true' : '';
        return this.request<GroceryListItem[]>(`/grocery_items/${query}`);
    }

    // An upsert: an existing line for the same Product/Ingredient gets this qty
    // and unit (set, never summed), is unchecked and becomes source=manual.
    async createGroceryItem(item: GroceryListItemCreate): Promise<GroceryListItem> {
        return this.request<GroceryListItem>('/grocery_item', {
            method: 'POST',
            body: JSON.stringify(item),
        });
    }

    // PUT is a partial update; `checked` alone keeps the line's source. A
    // false→true `checked` restocks the pantry (F14), and true→false reverses
    // that restock.
    async updateGroceryItem(itemId: number, update: GroceryListItemUpdate): Promise<GroceryListItem> {
        return this.request<GroceryListItem>(`/grocery_item/${itemId}`, {
            method: 'PUT',
            body: JSON.stringify(update),
        });
    }

    // keepalive: the Groceries tab may send it while the page is closing (F34).
    async deleteGroceryItem(itemId: number): Promise<GroceryListItem> {
        return this.request<GroceryListItem>(`/grocery_item/${itemId}`, {
            method: 'DELETE',
            keepalive: true,
        });
    }

    // Generates the week starting at startDate's local calendar date (clock time
    // ignored). The result's `lines` holds only the lines this run wrote, so
    // callers refetch the list afterwards.
    async generateGroceryList(startDate: Date): Promise<GroceryGenerateResult> {
        const startDateParam = startDate.toLocaleDateString('en-CA');
        return this.request<GroceryGenerateResult>(
            `/grocery_items/generate?start_date=${startDateParam}`,
            { method: 'POST' }
        );
    }
}

export const groceryAPI = new GroceryAPI();
