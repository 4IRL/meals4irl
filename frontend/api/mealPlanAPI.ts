import dayjs from "dayjs";

import { slotRows } from "@/lib/mealSlots";
import { MealPlan, MealPlanCreate } from "@/types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class MealPlanAPI extends BaseAPI {
    async createMealPlan(mealPlan: MealPlanCreate): Promise<MealPlan> {
        
        const formattedMealPlan = {
            ...mealPlan,
            date: dayjs(mealPlan.date).format("YYYY-MM-DD"),
        };

        return this.request<MealPlan>('/meal_plan', {
            method: 'POST',
            body: JSON.stringify(formattedMealPlan),
        });
    }

    async getMealPlans(): Promise<MealPlan[]> {
        return this.request<MealPlan[]>('/meal_plans/');
    }

    async getMealPlansDateBounded(startDate: Date): Promise<MealPlan[]> {
        const formattedDateString = startDate.toLocaleDateString("en-CA");
        return this.request<MealPlan[]>(`/meal_plans/?start_date=${formattedDateString}`);
    }

    // One slot's rows as the server holds them now, every user's included. The API has
    // no per-slot route, so this reads the seven days from `date` and keeps the slot.
    async getSlotMealPlans(date: Date, mealOfDay: string): Promise<MealPlan[]> {
        return slotRows(await this.getMealPlansDateBounded(date), { date, mealOfDay });
    }

    async getMealPlan(mealPlanId: number): Promise<MealPlan> {
        return this.request<MealPlan>(`/meal_plan/${mealPlanId}`);
    }

    async updateMealPlan(mealPlanId: number, mealPlan: Partial<MealPlan>): Promise<MealPlan> {
        return this.request<MealPlan>(`/meal_plan/${mealPlanId}`, {
            method: 'PUT',
            body: JSON.stringify(mealPlan),
        });
    }

    async deleteMealPlan(mealPlanId: number): Promise<MealPlan> {
        return this.request<MealPlan>(`/meal_plan/${mealPlanId}`, {
            method: 'DELETE',
        });
    }
}

export const mealPlanAPI = new MealPlanAPI();