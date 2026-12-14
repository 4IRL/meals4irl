import { useState } from "react";
import dayjs from 'dayjs';


import MealPlanCell from './MealPlanCell';
import { HiddenColumnsState } from '@/types/UITypes';
import { daysOfWeek, mealsOfDay } from '@/assets/constants';
import { MealPlan, Recipe } from "@/types/MealPlanTypes";
import MealPlanHeader from "./MealPlanHeaders";
import { addDays } from '@/lib/weeks';

type MealPlanGridProps = {
    getRecipeFromId: (recipe_id: number) => Recipe | null;
    getMealPlan: (dayOfWeek: string, mealOfDay: string) => MealPlan | null;
    getRecipeKindColor: (recipe: Recipe) => string;
    handleCellClick: (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string) => void
    dateWeekStartsWith: Date,
    mealPlansLoading: boolean,
    mealPlansError: string | null,
    retryFetchMealPlans: () => void,
}

function MealPlanGrid({ getRecipeFromId, getMealPlan, getRecipeKindColor, handleCellClick, dateWeekStartsWith, mealPlansLoading, mealPlansError, retryFetchMealPlans }: MealPlanGridProps) {

    // Start with all columns visible
    const [hiddenColumns, setHiddenColumns] = useState<HiddenColumnsState>({
        Days: false,
        Breakfast: false,
        Lunch: false,
        Dinner: false
    });

    const getColumnWidth = (column: string): string => {
        if (hiddenColumns[column]) return 'w-16';
        return 'flex-1';
    };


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
                {/* mealPlans still holds the last week that loaded, so on a failed
                    refetch the cells would show those meals under the newly-selected
                    week's dates. Show the failure instead of the wrong week. */}
                {mealPlansError ? (
                    <div className="flex flex-col items-center justify-center h-full text-center">
                        <p role="alert" className="text-red-500 mb-2">
                            {`Couldn't load this week's meal plans: ${mealPlansError}`}
                        </p>
                        <button type="button" className="underline" onClick={retryFetchMealPlans}>
                            Retry
                        </button>
                    </div>
                ) : mealPlansLoading ? (
                    <p className="text-gray-400">Loading meal plans...</p>
                ) : (
                    /* Build each row */
                    daysOfWeek.map((dayOfWeek, dayIndex) => (
                        <div key={`day-${dayIndex}`} className="flex space-x-2 flex-1 min-h-0">
                            {/* Day cell */}
                            <div className={`${getColumnWidth('Days')} transition-all duration-300 ease-in-out`}>
                                {!hiddenColumns.Days && (
                                    <div
                                        className="h-full cursor-pointer bg-gray-800 rounded-lg flex flex-col items-center justify-center border border-gray-700"
                                    // onClick={}
                                    >
                                        <p className="font-medium">{dayOfWeek}</p>
                                        <p className="text-sm text-gray-400">{dayjs(addDays(dateWeekStartsWith, dayIndex)).format('M/D')}</p>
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
                                        // A slot with several rows shows getMealPlan's first row, so a
                                        // slot mixing one user's leftover with another's fresh meal shows
                                        // whichever comes first (per-user cells are out of scope).
                                        return (
                                            <MealPlanCell
                                                handleCellClick={handleCellClick}
                                                dateWeekStartsWith={dateWeekStartsWith}
                                                dayOffset={dayIndex}
                                                mealOfDay={mealOfDay}
                                                recipe={recipe}
                                                recipeKindColor={recipe ? getRecipeKindColor(recipe) : ''}
                                                leftover={mealPlan?.leftover ?? false}
                                            />
                                        );

                                    })()}
                                </div>
                            ))}
                        </div>
                    ))
                )}
            </div>
        </div>
    )
}

export default MealPlanGrid;