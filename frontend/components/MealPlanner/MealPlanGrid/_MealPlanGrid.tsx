import { JSX, useEffect, useState } from "react";
import { ChevronRight } from 'lucide-react';


import MealPlanCell from './MealPlanCell.tsx';
// TODO: Figure out how to import these types correctly using aliases instead of all these ../*
import { HiddenColumnsState } from '../../../types/UITypes.ts';
import { daysOfWeek, mealsOfDay } from '../../../assets/constants.ts';
import { DayNotesCell, MealPlan, Recipe } from "../../../types/MealPlanTypes.ts";
import { mealPlanAPI } from "../../../apiServiceClasses/mealPlanAPI.ts";
import MealPlanHeader from "./MealPlanHeaders.tsx";

type MealPlanGridProps = {
    setShowMealSelectionPanel: (show: boolean) => void,
    setShowRecipePanel: (show: boolean) => void,
    setSelectedRecipe: (meal: Recipe | null) => void,
    getRecipe: (recipe_id: number) => Recipe | null;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipeTitles: string[],
    showMealSelectionPanel: boolean,
    showRecipePanel: boolean,
}

function MealPlanGrid({ setShowMealSelectionPanel, setShowRecipePanel, setSelectedRecipe, getRecipe, getRecipeKindColor, showMealSelectionPanel, showRecipePanel }: MealPlanGridProps) {
    const [mealPlan, setMealPlan] = useState<MealPlan[]>([]);

    // Start with all columns visible
    const [hiddenColumns, setHiddenColumns] = useState<HiddenColumnsState>({
        Days: false,
        Breakfast: false,
        Lunch: false,
        Dinner: false
    });

    const [showDayNoteModal, setShowDayNoteModel] = useState<boolean>(false)
    const dayNotesCells: DayNotesCell[] = []

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);


    const findDateWeekStartsWith = () => {
        const today = new Date();
        const thisSunday = new Date();
        const day: number = today.getDay();
        thisSunday.setDate(today.getDate() - day);
        return thisSunday;
    }
    const [dateWeekStartsWith, setDateWeekStartsWith] = useState<Date>(findDateWeekStartsWith())

    const fetchMealPlan = async () => {
        try {
            const mealPlan = await mealPlanAPI.getMealPlansDateBounded(dateWeekStartsWith);
            setMealPlan(mealPlan);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load meal plan');
            console.error('Load meal plan error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    };

    const getMealCell = (day: string, mealOfDay: string): MealPlan | null => {
        return mealPlan.find(cell => {
            let cellDate: Date = cell.date;
            // Even though ^Date, v string
            // console.log(typeof cellDate)
            // Hence "typecasting...sorta" to Date
            cellDate = new Date(cellDate)
            const year = cellDate.getUTCFullYear();
            const month = cellDate.getMonth();
            const cellDay = cellDate.getDate();
            const mealPlanDay = new Date(year, month-1, cellDay);
            return daysOfWeek[mealPlanDay.getDay()] == day && cell.mealOfDay == mealOfDay
        }) ?? null;
    }

    const getColumnWidth = (column: string): string => {
        if (hiddenColumns[column]) return 'w-16';
        return 'flex-1';
    };

    // If no meal is selected, offer user opportunity to assign or create new meal. If meal is selected, offer user recipe or ability to edit selection
    // const handleMealCellClick = (day: string, mealOfDay: string): void => {
    //     const mealPlanCell: MealPlanCell | undefined = getMealCell(day, mealOfDay);
    //     console.log(mealPlanCell?.date.getDay())
    //     console.log(mealPlanCell?.mealOfDay)
    //     const recipeId: number | undefined = mealPlanCell?.recipe_id;

    //     // Only one panel open at a time
    //     if (showRecipePanel) return;
    //     if (showMealSelectionPanel) return;

    //     if (recipeId) {
    //         setSelectedRecipe(getRecipe(recipeId));
    //         setShowRecipePanel(true);
    //     } else {
    //         setSelectedCell(mealPlanCell);
    //         setShowMealSelectionPanel(true);
    //     }
    // };

    // const handleDayCellClick = (day: string): void => {
    //     const dayNotesCell: DayNotesCell | undefined = getDayCell(day, mealOfDay);
    //     const note: string | undefined = dayNotesCell?.note;

    //     // Only one panel open at a time
    //     if (showRecipePanel) return;
    //     if (showMealSelectionPanel) return;

    //     if (recipeId) {
    //         setSelectedRecipe(getRecipe(recipeId));
    //         setShowDayNoteModel(true);
    //     } else {
    //         setShowMealSelectionPanel(true);
    //     }
    // };

    const clickCell = () => {

    }
    // Initialize on-load
    useEffect(() => {
        fetchMealPlan();
    }, []);

    // Re-initialize mealPlan on week change as up-down click scroll, left of Days column
    // TODO: Implement week changes
    // useEffect(() => fetchMealPlan(), [dateWeekStartsWith])

    return (
        <div className="h-full flex flex-col overflow-hidden">
            <div id="mealsHeader" className="flex mb-6 space-x-4">
                {Object.keys(hiddenColumns).map((columnName: string, i: number) => (
                    <MealPlanHeader
                        key={i}
                        getColumnWidth={getColumnWidth}
                        setHiddenColumns={setHiddenColumns}
                        hiddenColumns={hiddenColumns}
                        hideColumn={hiddenColumns[columnName]}
                        columnName={columnName}
                    />
                ))}
            </div>

            <div className="flex-grow flex flex-col overflow-y-auto" style={{ gap: '0.5rem' }}>
                {/* Build each row */}
                {daysOfWeek.map((day, dayIndex) => (
                    <div key={`day-${dayIndex}`} className="flex space-x-2 flex-1 min-h-0">
                        {/* Day cell */}
                        <div className={`${getColumnWidth('Days')} transition-all duration-300 ease-in-out`}>
                            {!hiddenColumns.Days && (
                                <div
                                    className="h-full cursor-pointer bg-gray-800 rounded-lg flex items-center justify-center border border-gray-700"
                                // onClick={}
                                >
                                    <p className="font-medium">{day}</p>
                                </div>
                            )}
                        </div>

                        {/* Meal cells */}
                        {mealsOfDay.map((mealOfDay, mealOfDayIndex) => (
                            <div
                                key={`day-${dayIndex}-meal-${mealOfDayIndex}`}
                                className={`${getColumnWidth(mealOfDay)} transition-all duration-300 ease-in-out`}
                            >
                                {!hiddenColumns[mealOfDay] && (() => {
                                    const mealCell = getMealCell(day, mealOfDay);
                                    const recipe = mealCell ? getRecipe(mealCell.recipe_id ?? 0) : null;
                                    return (
                                        <MealPlanCell
                                            clickCell={clickCell}
                                            recipeTitle={recipe?.title}
                                            recipeKindColor={recipe ? getRecipeKindColor(recipe) : ''}
                                        />
                                    );
                                })()}
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    )
}

export default MealPlanGrid;