import { User, UserCreate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class UsersAPI extends BaseAPI {
    async createUser(user: UserCreate): Promise<User> {
        return this.request<User>('/user', {
            method: 'POST',
            body: JSON.stringify(user),
        });
    }

    async getUsers(): Promise<User[]> {
        return this.request<User[]>('/users/');
    }

    async updateUser(userId: number, user: Partial<User>): Promise<User> {
        return this.request<User>(`/user/${userId}`, {
            method: 'PUT',
            body: JSON.stringify(user),
        });
    }

    async deleteUser(userId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/user/${userId}`, {
            method: 'DELETE',
        });
    }
}

export const usersAPI = new UsersAPI();