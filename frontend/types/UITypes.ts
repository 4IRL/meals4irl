// import { Recipe } from "./MealPlanTypes";

export interface CellPosition {
    day: string;
    mealType: string;
}
export interface HiddenColumnsState {
    Days: boolean;
    Breakfast: boolean;
    Lunch: boolean;
    Dinner: boolean;
    [key: string]: boolean;
}