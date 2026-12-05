import { Store, StoreCreate, StoreUpdate } from "@/types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class StoresAPI extends BaseAPI {
    async createStore(store: StoreCreate): Promise<Store> {
        return this.request<Store>('/store', {
            method: 'POST',
            body: JSON.stringify(store),
        });
    }

    async getStores(): Promise<Store[]> {
        return this.request<Store[]>('/stores/');
    }

    async getStore(storeId: number): Promise<Store> {
        return this.request<Store>(`/store/${storeId}`);
    }

    // PUT is a partial update: omitted fields keep their stored value.
    async updateStore(storeId: number, store: StoreUpdate): Promise<Store> {
        return this.request<Store>(`/store/${storeId}`, {
            method: 'PUT',
            body: JSON.stringify(store),
        });
    }

    // The backend refuses with 409 while a Product references the store.
    async deleteStore(storeId: number): Promise<Store> {
        return this.request<Store>(`/store/${storeId}`, {
            method: 'DELETE',
        });
    }
}

export const storesAPI = new StoresAPI();
