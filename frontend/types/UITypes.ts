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
