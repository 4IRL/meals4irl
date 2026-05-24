import { JSX, useEffect, useState } from "react";
import { ChevronRight } from 'lucide-react';


import MealPlanCell from './MealPlanCell.tsx';
// TODO: Figure out how to import these types correctly using aliases instead of all these ../*
import { HiddenColumnsState } from '../../../types/UITypes.ts';
import { daysOfWeek, mealsOfDay } from '../../../assets/constants.ts';
import { DayNotesCell, MealPlan, MealPlanCellSelection, Recipe } from "../../../types/MealPlanTypes.ts";
import { mealPlanAPI } from "../../../apiServiceClasses/mealPlanAPI.ts";
import MealPlanHeader from "./MealPlanHeaders.tsx";

type MealPlanGridProps = {
    setShowMealSelectionPanel: (show: boolean) => void;
    setShowRecipePanel: (show: boolean) => void;
    setSelectedCell: (plan: MealPlan | MealPlanCellSelection) => void;
    setSelectedRecipe: (recipe: Recipe | null) => void;
    getRecipeFromId: (recipe_id: number) => Recipe | null;
    getMealPlan: (dayOfWeek: string, mealOfDay: string) => MealPlan | null;
    getRecipeKindColor: (recipe: Recipe) => string;
    handleCellClick: (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string) => void
    dateWeekStartsWith: Date,
}

function MealPlanGrid({ setShowMealSelectionPanel, setSelectedCell, getRecipeFromId, getMealPlan, getRecipeKindColor, handleCellClick, dateWeekStartsWith }: MealPlanGridProps) {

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

    const getColumnWidth = (column: string): string => {
        if (hiddenColumns[column]) return 'w-16';
        return 'flex-1';
    };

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
                {daysOfWeek.map((dayOfWeek, dayIndex) => (
                    <div key={`day-${dayIndex}`} className="flex space-x-2 flex-1 min-h-0">
                        {/* Day cell */}
                        <div className={`${getColumnWidth('Days')} transition-all duration-300 ease-in-out`}>
                            {!hiddenColumns.Days && (
                                <div
                                    className="h-full cursor-pointer bg-gray-800 rounded-lg flex items-center justify-center border border-gray-700"
                                // onClick={}
                                >
                                    <p className="font-medium">{dayOfWeek}</p>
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
                                    const mealPlan: MealPlan | null = getMealPlan(dayOfWeek, mealOfDay);
                                    const recipe: Recipe | null = mealPlan ? getRecipeFromId(mealPlan.recipe_id) : null;
                                    return (
                                        <MealPlanCell
                                            setShowMealSelectionPanel={setShowMealSelectionPanel}
                                            setSelectedCell={setSelectedCell}
                                            handleCellClick={handleCellClick}
                                            dateWeekStartsWith={dateWeekStartsWith}
                                            dayOffset={dayIndex}
                                            mealOfDay={mealOfDay}
                                            recipe={recipe}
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