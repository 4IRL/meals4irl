// import { Recipe } from "./MealPlanTypes";

export interface CellPosition {
    day: string;
    mealType: string;
}
export interface HiddenColumnsState {
    days: boolean;
    Breakfast: boolean;
    Lunch: boolean;
    Dinner: boolean;
    [key: string]: boolean;
}

export interface ColumnInfo {
    id: string;
    label: string;
    hidden: boolean;
}

export interface MealPlanCell {
  id: number;
  key: string; //{`${day}-${type}`}
  meal: string; // Recipe.title
  
  recipe_id: number;
  user_id: number;
}