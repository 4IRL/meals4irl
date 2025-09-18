import { User, UserCreate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class UsersAPI extends BaseAPI {
    async createUser(recipeItem: UserCreate): Promise<User> {
        return this.request<User>('/recipe_kind', {
            method: 'POST',
            body: JSON.stringify(recipeItem),
        });
    }

    async getUsers(): Promise<User[]> {
        return this.request<User[]>('/recipe_kinds/');
    }

    async updateUser(UserId: number, User: Partial<User>): Promise<User> {
        return this.request<User>(`/recipe_kind/${UserId}`, {
            method: 'PUT',
            body: JSON.stringify(User),
        });
    }

    async deleteUser(UserId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/recipe_kind/${UserId}`, {
            method: 'DELETE',
        });
    }
}

export const usersAPI = new UsersAPI();