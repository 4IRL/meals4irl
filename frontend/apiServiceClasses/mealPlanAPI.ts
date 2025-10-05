import dayjs from "dayjs";

import { MealPlan, MealPlanCreate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class MealPlanAPI extends BaseAPI {
    async createMealPlan(mealPlan: MealPlanCreate): Promise<MealPlan> {
        console.log(mealPlan)
        console.log(JSON.stringify(mealPlan))
        
        const formattedMealPlan = {
            ...mealPlan,
            date: dayjs(mealPlan.date).format("YYYY-MM-DD"),
        };
        console.log(JSON.stringify(formattedMealPlan))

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

    async getMealPlan(mealPlanId: number): Promise<MealPlan> {
        return this.request<MealPlan>(`/meal_plan/${mealPlanId}`);
    }

    async updateMealPlan(mealPlanId: number, mealPlan: Partial<MealPlan>): Promise<MealPlan> {
        return this.request<MealPlan>(`/meal_plan/${mealPlanId}`, {
            method: 'PUT',
            body: JSON.stringify(mealPlan),
        });
    }

    async deleteMealPlan(mealPlanId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/meal_plan/${mealPlanId}`, {
            method: 'DELETE',
        });
    }
}

export const mealPlanAPI = new MealPlanAPI();