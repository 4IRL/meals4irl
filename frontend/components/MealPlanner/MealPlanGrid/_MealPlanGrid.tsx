import { useState } from "react";

import DayCell from './DayCell';
import MealPlanCell from './MealPlanCell';
import { HiddenColumnsState } from '@/types/UITypes';
import { daysOfWeek, mealsOfDay } from '@/assets/constants';
import { Recipe } from "@/types/MealPlanTypes";
import MealPlanHeader from "./MealPlanHeaders";
import type { SlotBox } from '@/lib/mealSlots';
import { addDays } from '@/lib/weeks';

type MealPlanGridProps = {
    getRecipeFromId: (recipe_id: number) => Recipe | null;
    // One box for a shared meal, one per person for separate meals.
    getSlotBoxes: (day: Date, mealOfDay: string) => SlotBox[];
    getRecipeKindColor: (recipe: Recipe) => string;
    handleCellClick: (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string, user_id?: number) => void
    getDayNote: (day: Date) => string | null;
    handleDayClick: (day: Date) => void;
    dateWeekStartsWith: Date,
    mealPlansLoading: boolean,
    mealPlansError: string | null,
    retryFetchMealPlans: () => void,
}

function MealPlanGrid({ getRecipeFromId, getSlotBoxes, getRecipeKindColor, handleCellClick, getDayNote, handleDayClick, dateWeekStartsWith, mealPlansLoading, mealPlansError, retryFetchMealPlans }: MealPlanGridProps) {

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
                        <div key={`day-${dayIndex}`} data-day-row className="flex gap-1 flex-1 sm:gap-2">
                            {/* Day cell. It holds the row's least height, not the row itself, so that a
                                row still grows for a note in large text. */}
                            <div className={`${getColumnWidth('Days')} min-h-11 tall:min-h-15 transition-all duration-300 ease-in-out`}>
                                {!hiddenColumns.Days && (
                                    <DayCell
                                        date={addDays(dateWeekStartsWith, dayIndex)}
                                        dayOfWeek={dayOfWeek}
                                        note={getDayNote(addDays(dateWeekStartsWith, dayIndex))}
                                        onClick={() => handleDayClick(addDays(dateWeekStartsWith, dayIndex))}
                                    />
                                )}
                            </div>

                            {/* Meal cells */}
                            {mealsOfDay.map((mealOfDay, mealOfDayIndex) => (
                                <div
                                    key={`day-${dayIndex}-meal-${mealOfDayIndex}`}
                                    className={`${getColumnWidth(mealOfDay)} transition-all duration-300 ease-in-out`}
                                >
                                    {!hiddenColumns[mealOfDay] && (() => {
                                        const boxes = getSlotBoxes(addDays(dateWeekStartsWith, dayIndex), mealOfDay).map(({ person, plan }) => {
                                            const recipe = plan ? getRecipeFromId(plan.recipe_id) : null;
                                            return (
                                                <MealPlanCell
                                                    key={person?.id ?? 'everyone'}
                                                    handleCellClick={handleCellClick}
                                                    dateWeekStartsWith={dateWeekStartsWith}
                                                    dayOffset={dayIndex}
                                                    mealOfDay={mealOfDay}
                                                    recipe={recipe}
                                                    recipeKindColor={recipe ? getRecipeKindColor(recipe) : ''}
                                                    leftover={plan?.leftover ?? false}
                                                    person={person}
                                                />
                                            );
                                        });
                                        // Side by side, so a split row stays as high as the others; on a phone
                                        // a third person wraps below.
                                        return boxes.length === 1 ? boxes : <div className="flex flex-wrap gap-0.5 w-full h-full sm:gap-1">{boxes}</div>;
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