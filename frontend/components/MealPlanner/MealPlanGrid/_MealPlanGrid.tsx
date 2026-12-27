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
        if (hiddenColumns[column]) return 'w-12 sm:w-16 shrink-0';
        return 'flex-1 min-w-0';
    };


    return (
        <div className="flex-[1_0_auto] flex flex-col lg:flex-1 lg:min-h-0 lg:overflow-hidden">
            <div id="mealsHeader" className="sticky top-0 z-[1] flex pb-2 gap-1 bg-gray-900 sm:gap-2 lg:pb-6">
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

            <div className="flex-grow flex flex-col gap-1 lg:gap-2 lg:min-h-0 lg:overflow-y-auto">
                {/* mealPlans still holds the last week that loaded, so on a failed
                    refetch the cells would show those meals under the newly-selected
                    week's dates. Show the failure instead of the wrong week. */}
                {mealPlansError ? (
                    <div className="flex flex-col items-center justify-center h-full text-center">
                        <p role="alert" className="text-red-500 mb-2">
                            {`Couldn't load this week's meal plans: ${mealPlansError}`}
                        </p>
                        <button type="button" className="min-h-12 underline" onClick={retryFetchMealPlans}>
                            Retry
                        </button>
                    </div>
                ) : mealPlansLoading ? (
                    <p className="text-gray-400">Loading meal plans...</p>
                ) : (
                    /* Build each row */
                    daysOfWeek.map((dayOfWeek, dayIndex) => (
                        <div key={`day-${dayIndex}`} data-day-row className="flex gap-1 flex-1 min-h-11 tall:min-h-13.5 sm:gap-2">
                            {/* Day cell */}
                            <div className={`${getColumnWidth('Days')} transition-all duration-300 ease-in-out`}>
                                {!hiddenColumns.Days && (
                                    <div
                                        className="h-full leading-tight cursor-pointer bg-gray-800 rounded-lg flex flex-col items-center justify-center border border-gray-700"
                                    // onClick={}
                                    >
                                        <p className="font-medium">
                                            <span className="sm:hidden">{dayOfWeek.slice(0, 3)}</span>
                                            <span className="hidden sm:inline">{dayOfWeek}</span>
                                        </p>
                                        <p className="text-sm leading-tight text-gray-400">{dayjs(addDays(dateWeekStartsWith, dayIndex)).format('M/D')}</p>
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